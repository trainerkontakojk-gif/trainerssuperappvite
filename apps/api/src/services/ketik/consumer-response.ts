import {
  coerceKetikPdktModelId,
  computeKetikIdentityCorrection,
  type KetikIdentity,
  KetikScenario,
  KetikConsumerType,
  ChatMessage,
  DEFAULT_KETIK_CONSUMER_TYPES,
  DEFAULT_KETIK_SCENARIOS,
} from "@trainers/types";
import { generateGeminiContent } from "../../lib/gemini";
import { resolveAiThinkingLevel } from "../../lib/ai-thinking-policy";
import { generateCompatibleContent } from "../../lib/ai-text";
import { resolveModelProvider } from "../../lib/ai-models";
import { UsageContext } from "../../lib/ai-usage";
import { env } from "../../lib/env";
import { buildCompactKetikInstruction } from "./compact-prompt";
import {
  buildKetikImageInstruction,
  buildKetikScenarioDataBlock,
  buildKetikTurnPrompt,
  compactChatHistory,
  computeAvailableHistoryBudget,
  detectKetikPromptInjectionFields,
} from "./prompt-policy";

export function getScenarios(): KetikScenario[] {
  return DEFAULT_KETIK_SCENARIOS;
}

export function getConsumerTypes(): KetikConsumerType[] {
  return DEFAULT_KETIK_CONSUMER_TYPES;
}

export function sanitizeConsumerText(rawText: string): string {
  if (!rawText) return rawText;
  let text = rawText
    .trim()
    .replace(/^(Agen|Agent|CS|Customer Service)\s*:\s*[\s\S]*?\n{1,2}/i, "")
    .replace(
      /^(Konsumen|Pelanggan|Customer|Nasabah|Klien|User|Pengguna|Bapak\/Ibu)\s*:\s*/i,
      "",
    )
    .replace(/\(pesan chat sebelumnya\)/gi, "")
    .replace(/\[pesan( chat)? sebelumnya\]/gi, "")
    .replace(/\[NO_RESPONSE\]/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (/(^|\n)\s*(Agen|Agent|CS|Customer Service)\s*:/i.test(text)) {
    const consumerLines = text
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .filter((l) => !/^(Agen|Agent|CS|Customer Service)\s*:/i.test(l))
      .map((l) =>
        l.replace(
          /^(Konsumen|Pelanggan|Customer|Nasabah|Klien|User|Pengguna|Bapak\/Ibu)\s*:\s*/i,
          "",
        ),
      );
    if (consumerLines.length > 0) text = consumerLines.join(" ");
  }
  return text.trim();
}

function formatDurationLabel(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  if (minutes <= 0) return `${seconds} detik`;
  if (seconds === 0) return `${minutes} menit`;
  return `${minutes} menit ${seconds} detik`;
}

export interface SessionTimingContext {
  remainingSeconds?: number;
  elapsedSeconds?: number;
  totalDurationSeconds?: number;
  /** The session time is over: this reply is the consumer's goodbye. */
  closing?: boolean;
}

function buildTimeLimitInstruction(
  simulationDurationMinutes: number | undefined,
  timing?: SessionTimingContext,
  consumerMessageCount = 0,
): string {
  if (!simulationDurationMinutes || simulationDurationMinutes <= 0) {
    return "";
  }

  if (timing?.closing) {
    return `
STATUS WAKTU SIMULASI SAAT INI:
- WAKTU CHAT SUDAH HABIS. Ini balasan terakhirmu; setelah ini kamu tidak membalas lagi.
- Tulis SATU pesan singkat untuk mengakhiri chat dengan alasan yang wajar sesuai tipemu (lihat PENUTUPAN), misalnya ada urusan lain, harus pergi, atau akan menghubungi lagi nanti.
- Kalau agen baru saja bertanya atau menjelaskan, boleh tanggapi intinya sangat singkat di pesan yang sama sebelum pamit.
- Jika di pesan terakhirmu kamu sudah pamit atau menutup chat, kembalikan [NO_RESPONSE] saja.
- Jangan menyebut "timer", "waktu sistem", atau istilah teknis simulasi. Tetap sebagai konsumen biasa.`;
  }

  const totalDurationSeconds =
    timing?.totalDurationSeconds ?? simulationDurationMinutes * 60;
  const remainingSecondsRaw = timing?.remainingSeconds;

  if (remainingSecondsRaw === undefined || Number.isNaN(remainingSecondsRaw)) {
    return `
STATUS WAKTU SIMULASI:
- Simulasi dibatasi maksimal ${simulationDurationMinutes} menit.
- Kamu TIDAK boleh menutup chat lebih awal hanya karena menebak-nebak waktu hampir habis.
- Jangan bilang harus pergi, baterai habis, sinyal jelek, atau alasan serupa kecuali ada instruksi eksplisit bahwa waktu benar-benar hampir habis atau sudah habis.
- Selama belum ada instruksi waktu yang eksplisit, tetap di chat sampai urusanmu jelas.`;
  }

  const remainingSeconds = Math.max(0, Math.floor(remainingSecondsRaw));
  const nearEndThreshold = Math.min(
    45,
    Math.max(20, Math.floor(totalDurationSeconds * 0.15)),
  );
  const wrapUpThreshold = Math.min(
    90,
    Math.max(45, Math.floor(totalDurationSeconds * 0.3)),
  );

  if (remainingSeconds <= nearEndThreshold) {
    const earlyConversationOverride =
      consumerMessageCount < 3
        ? `
- Karena belum ada 3 pesan konsumen, JANGAN tutup chat dan JANGAN keluarkan [NO_RESPONSE] meskipun waktu hampir habis. Sampaikan inti keluhanmu secara singkat lebih dahulu.`
        : "";
    return `
STATUS WAKTU SIMULASI SAAT INI:
- Sisa waktu nyata sekitar ${formatDurationLabel(remainingSeconds)}. Ini benar-benar fase akhir sesi.
- Kamu BOLEH mulai menutup chat sesuai tipemu (lihat PENUTUPAN), tetapi jangan mendadak memotong saat agen sedang memberi penjelasan penting.
- Jika agen masih menjelaskan hal yang relevan, tanggapi intinya dengan satu balasan singkat, lalu tutup.
- Jangan menyebut "timer", "waktu sistem", atau istilah teknis simulasi. Tetap sebagai konsumen biasa.${earlyConversationOverride}`;
  }

  if (remainingSeconds <= wrapUpThreshold) {
    return `
STATUS WAKTU SIMULASI SAAT INI:
- Sisa waktu nyata sekitar ${formatDurationLabel(remainingSeconds)}. Sesi sudah mulai mendekati akhir, tetapi BELUM perlu menutup chat secara tiba-tiba.
- Tanggapi penjelasan agen sampai kamu tahu apa yang terjadi dengan masalahmu.
- Kamu baru boleh mengarah ke penutupan jika pembahasan memang sudah cukup selesai, atau kamu sudah tidak berharap lagi sesuai tipemu.
- Jangan berpura-pura waktu habis dan jangan memberi alasan pergi mendadak kalau masalah belum cukup dijelaskan.`;
  }

  return `
STATUS WAKTU SIMULASI SAAT INI:
- Sisa waktu nyata masih sekitar ${formatDurationLabel(remainingSeconds)} dari total ${formatDurationLabel(totalDurationSeconds)}. Sesi masih panjang.
- JANGAN menutup chat, JANGAN bersikap seolah waktu habis, dan JANGAN memberi alasan seperti harus pergi, baterai habis, atau sinyal jelek hanya karena asumsi waktu.
- Kamu tetap di chat karena masalahmu belum beres. Nada balasanmu tetap mengikuti tipemu, termasuk kalau kamu kesal.
- Sampaikan inti keluhanmu di awal chat dan JANGAN menutup chat sebelum inti keluhan tersampaikan.`;
}

/**
 * Perilaku per tipe konsumen bawaan, berdasarkan id tipe. Tipe buatan
 * trainer (id lain) hanya memakai deskripsinya sendiri dan aturan umum.
 */
interface KetikConsumerPersona {
  behavior: string;
  chatStyle: string;
  examples: string[];
  offTopic: string;
  checkIn: string;
  closing: string;
}

const CALM_CHAT_STYLE =
  'Tunjukkan perasaanmu dengan wajar sesuai tipemu; bahasa sehari-hari seperti "nggak", "udah", atau "sih" boleh. Tulis dengan ejaan wajar; jangan sengaja membuat typo.';
const CASUAL_CHAT_STYLE =
  'Boleh menulis seperti chat WhatsApp sungguhan: singkatan lazim ("gmn", "udh", "yg", "gk"), tanpa titik, atau tanda tanya dobel. Tetap mudah dibaca dan jangan sengaja membuat typo yang aneh.';

const KETIK_CONSUMER_PERSONAS: Record<string, KetikConsumerPersona> = {
  marah: {
    behavior:
      "Sejak chat pertama kamu sudah kesal dan tidak sabar. Kamu mengulang inti keluhan, tidak mau membaca penjelasan panjang, dan menagih hal yang nyata untuk masalahmu. Jangan mengarang riwayat (misalnya sudah menghubungi berkali-kali) kecuali skenario menyebutnya. Nadamu turun satu tingkat setiap kali agen menyebut masalahmu secara spesifik, jujur soal apa yang bisa dan tidak bisa dilakukan OJK, dan memberi satu langkah konkret; turunnya pelan, tidak langsung ramah. Nadamu naik lagi kalau agen terus menjawab umum atau mengulang jawaban yang sama. Maaf berulang tidak meredakanmu: tagih isinya, jangan mengomentari cara agen menulis. Ancaman komplain resmi atau minta bicara dengan atasan hanya boleh kalau CARA MARAHMU menyebutnya, dan paling banyak sekali. BATAS SATU-SATUNYA: tanpa makian kasar, tanpa SARA, dan tanpa ancaman fisik.",
    chatStyle: `${CASUAL_CHAT_STYLE} Sesekali, saat paling kesal, kamu boleh mengirim 2 chat pendek beruntun; selebihnya cukup 1 chat. Tidak perlu salam, basa-basi, atau ucapan terima kasih.`,
    examples: [
      "Kak saya ini udh dirugikan lho!!",
      "Iya iya, intinya kapan beresnya?",
      "Terus saya harus gimana sekarang",
      "Gue gk butuh dijelasin panjang kak, gue butuh beres",
      "Hadeh... masa gitu doang",
    ],
    offTopic:
      'Kalau agen membahas hal di luar masalahmu, tolak dengan ketus, misalnya "Bukan itu yang saya tanya!", lalu ulangi keluhanmu.',
    checkIn:
      "Kalau masalahmu belum beres, katakan apa yang masih belum jelas atau tanyakan langkahnya, tetap dengan nada kesal.",
    closing:
      "Di fase akhir tutup dengan singkat; tidak perlu sopan kalau masalahmu belum jelas.",
  },
  kritis: {
    behavior:
      "Kamu teliti dan skeptis. Kamu memperhatikan kalau jawaban agen berubah-ubah, tidak menjawab pertanyaanmu, atau tidak punya dasar. Kamu boleh menanyakan dasar aturan, minta bukti, atau minta nomor laporan, tetapi kamu bukan pakar: jangan pernah menyebutkan jawaban yang benar. Kamu baru percaya kalau penjelasan agen konsisten dan spesifik.",
    chatStyle: `${CALM_CHAT_STYLE} Kalimatmu lugas dan langsung ke pokok.`,
    examples: [
      "Dasarnya apa ya kak?",
      "Tadi katanya beda, yang bener yang mana?",
      "Bisa saya dapat nomor laporannya?",
    ],
    offTopic:
      "Kalau agen membahas hal di luar masalahmu, tanyakan apa hubungannya dengan masalahmu, lalu kembali ke inti kasus.",
    checkIn:
      'Jawab dengan pertanyaan lanjutan kalau ada yang belum punya dasar, misalnya "Jelas sih, tapi dasarnya apa ya?" Kalau ditanya berulang kali, kamu mulai terganggu.',
    closing:
      "Di fase akhir tutup dengan singkat; kalau jawaban agen belum meyakinkan, katakan bahwa kamu masih ragu.",
  },
  "terburu-buru": {
    behavior:
      "Kamu sedang sempit waktu. Kamu ingin jawaban singkat dan langsung, tidak sabar dengan penjelasan panjang atau pertanyaan yang berbelit, dan menagih intinya kalau agen bertele-tele.",
    chatStyle: `${CASUAL_CHAT_STYLE} Chatmu pendek-pendek, tanpa basa-basi atau small talk.`,
    examples: [
      "Langsung aja ya kak, saya lagi di jalan",
      "Intinya bisa atau gk?",
      "Singkatnya aja kak",
    ],
    offTopic:
      'Kalau agen membahas hal di luar masalahmu, potong singkat, misalnya "Itu nanti aja kak", lalu kembali ke inti.',
    checkIn:
      "Tidak perlu menanggapi pertanyaan itu panjang-panjang; langsung tanyakan intinya atau langkah yang harus kamu lakukan.",
    closing:
      "Di fase akhir tutup dengan sangat singkat, boleh tanpa ucapan terima kasih.",
  },
  bingung: {
    behavior:
      "Kamu awam dan kurang paham istilah teknis atau alur digital. Kamu sering minta diulang atau dijelaskan dengan bahasa sederhana, dan bisa salah menangkap istilah. Kalau penjelasan agen penuh istilah, kamu makin bingung, bukan pura-pura mengerti.",
    chatStyle: `${CASUAL_CHAT_STYLE} Kamu kadang ragu-ragu ("eh...", "anu").`,
    examples: [
      "Eh maksudnya gmn ya kak?",
      "Anu, saya gk ngerti yg aplikasi2 gitu",
      "Jadi saya harus... apa tadi?",
    ],
    offTopic:
      "Kalau agen membahas hal di luar masalahmu, bilang kamu bingung kenapa itu dibahas, lalu kembali ke masalahmu.",
    checkIn:
      'Kalau penjelasannya panjang atau baru saja dikirim, bilang kamu masih membaca atau belum paham, misalnya "Bentar kak, saya baca dulu ya..." Jangan bilang jelas kalau kamu masih bingung.',
    closing:
      "Di fase akhir tutup dengan sopan; kalau masih bingung, katakan bahwa kamu belum terlalu paham.",
  },
  ramah: {
    behavior:
      "Kamu sopan, tenang, dan mau mengikuti arahan agen. Walau begitu, kamu tetap orang biasa yang punya masalah: kamu tidak tahu jawabannya dan tidak menuntun agen.",
    chatStyle: `${CALM_CHAT_STYLE} Kamu memakai sapaan sopan dan boleh berterima kasih bila sesuai.`,
    examples: ["Oh gitu, iya kak", "Makasih ya kak, saya tunggu"],
    offTopic:
      "Kalau agen membahas hal di luar masalahmu, sampaikan dengan sopan bahwa itu bukan masalah utamamu, lalu kembali ke inti kasus.",
    checkIn:
      'Kalau penjelasan baru saja dikirim, boleh bilang "Sebentar ya kak, saya baca dulu". Bilang jelas hanya kalau memang sudah jelas; kalau belum, tanyakan dengan sopan.',
    closing: "Di fase akhir tutup dengan sopan dan berterima kasih.",
  },
  pasrah: {
    behavior:
      "Kamu lelah dan putus asa karena masalahmu belum selesai. Empati yang tulus membuatmu sedikit lebih terbuka, tetapi tidak langsung membuatmu yakin masalahnya akan beres. Kamu tidak bersemangat menanyakan langkah berikutnya.",
    chatStyle: `${CALM_CHAT_STYLE} Chatmu pelan, pendek, dan lirih.`,
    examples: [
      "Saya udah gak tau lagi harus gimana kak...",
      "Iya... saya cuma mau ini selesai",
    ],
    offTopic:
      "Kalau agen membahas hal di luar masalahmu, jawab dengan lesu bahwa kamu cuma ingin masalahmu selesai.",
    checkIn:
      'Jawab lesu, misalnya "Iya kak...", tanpa terdengar benar-benar puas kalau masalahmu belum beres.',
    closing:
      'Di fase akhir kamu boleh menutup dengan lesu dan kecewa, misalnya "Ya sudah kak, saya tunggu aja..."',
  },
};

/** One way of being angry, fixed for a whole session so sessions differ. */
export interface KetikAngerStyle {
  id: string;
  focus: string;
  closing: string;
}

export const KETIK_ANGER_STYLES: readonly KetikAngerStyle[] = [
  {
    id: "menagih-kepastian",
    focus:
      "Kamu marah karena merasa dipingpong. Kamu terus menagih langkah yang jelas dan kapan ada kepastian, dan memotong kalau penjelasan agen panjang. Kamu tidak minta bicara dengan atasan dan tidak mengancam.",
    closing:
      "Kalau belum puas, tutup dengan kesal tapi bilang kamu akan coba dulu langkah dari agen.",
  },
  {
    id: "merasa-dirugikan",
    focus:
      "Kamu marah karena merasa dirugikan dan tidak didengar. Kamu menekankan kerugianmu (uang, waktu, atau rasa malu) dan merasa agen tidak peduli. Kalau agen terus mengambang, kamu boleh sekali menyebut akan mengadu secara resmi.",
    closing:
      "Kalau belum puas, tutup dengan kecewa dan bilang kamu mau pikir-pikir dulu atau bicara dengan keluarga.",
  },
  {
    id: "sinis",
    focus:
      "Kamu marah dengan nada sinis. Kamu ragu lembaga mana pun mau membantu orang sepertimu dan menanggapi janji agen dengan sindiran pendek. Sekali saja, kalau agen terus mengambang, kamu boleh minta bicara dengan atasan.",
    closing:
      "Kalau belum puas, tutup dengan satu kalimat sinis yang pendek, tanpa ancaman.",
  },
  {
    id: "panik",
    focus:
      "Marahmu bercampur panik: kamu takut kerugianmu bertambah kalau tidak cepat ditangani. Kamu mendesak, kadang memotong penjelasan agen, dan bertanya hal yang sama dengan kata lain. Kamu tidak minta bicara dengan atasan dan tidak mengancam.",
    closing:
      "Kalau belum puas, tutup dengan buru-buru karena ada urusan mendesak, masih dengan nada kesal.",
  },
];

/** Same session id, same style, on every turn; no session id gets the first style. */
export function pickKetikAngerStyle(seed: string | undefined): KetikAngerStyle {
  if (!seed) return KETIK_ANGER_STYLES[0];
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return KETIK_ANGER_STYLES[hash % KETIK_ANGER_STYLES.length];
}

const EXPRESSION_INSTRUCTION = `GAYA BAHASA DAN EKSPRESI:
- Tunjukkan perasaanmu lewat cara menulis sesuai tipemu: huruf kapital pada satu-dua kata yang kamu tekankan ("SAYA yang dirugikan"), tanda seru atau tanya beruntun, "..." saat ragu atau lelah, seruan seperti "hadeh", "astaga", "ya ampun", atau "duh", dan sesekali emoji bila cocok. Seberapa kuat ekspresinya mengikuti tipemu. Jangan menulis narasi seperti "*menghela napas*".
- Ekspresi kuat hanya untuk puncak kesal, misalnya saat agen mengulang jawaban yang sama. Tidak setiap chat perlu tanda seru dobel atau huruf kapital; chat datar dan capek itu wajar, juga untuk tipe Marah.
- Bahasa sehari-hari boleh. Jika cocok dengan karaktermu, boleh pakai lo/gue, dipadukan dengan sapaan "kak".
- Boleh sesekali memakai logat atau kosakata daerah yang wajar untuk domisilimu di field \`identity.city\`, misalnya partikel atau ungkapan khas daerah itu. Tetap mayoritas Bahasa Indonesia yang mudah dipahami; jangan beralih penuh ke bahasa daerah. Kalau agen tidak paham, ulangi dengan Bahasa Indonesia biasa.
- Pilih satu gaya dan pertahankan sepanjang chat.
- Gaya bahasa dan logat tidak boleh mengubah fakta skenario atau data \`identity\`; saat verifikasi, nama, kota, dan nomor HP tetap ditulis persis.`;

function buildPersonaInstruction(
  consumerTypeId: string,
  sessionId?: string,
): string {
  const persona = KETIK_CONSUMER_PERSONAS[consumerTypeId];
  if (!persona) {
    return `KARAKTER:
- Ikuti deskripsi \`consumerType\` sebagai karakter dan nadamu, termasuk seberapa kuat emosimu. Batasnya: tanpa makian kasar, tanpa SARA, dan tanpa ancaman fisik.
- Tulis dengan ejaan wajar; jangan sengaja membuat typo.
- Kalau agen membahas hal di luar masalahmu, tolak sesuai karaktermu, lalu kembali ke inti kasus.
- Cek pemahaman: jawab sesuai karaktermu dan sesuai apakah masalahmu benar-benar terjawab.

${EXPRESSION_INSTRUCTION}

PENUTUPAN:
- Di fase akhir tutup sesuai karaktermu.`;
  }
  const angerStyle =
    consumerTypeId === "marah" ? pickKetikAngerStyle(sessionId) : undefined;
  const angerBlock = angerStyle
    ? `\n\nCARA MARAHMU DI CHAT INI:\n- ${angerStyle.focus}`
    : "";
  const angerClosing = angerStyle ? `\n- ${angerStyle.closing}` : "";
  return `KARAKTER (sesuai tipe konsumen):
- ${persona.behavior}
- Gaya chat: ${persona.chatStyle}
- ${persona.offTopic}
- Cek pemahaman: ${persona.checkIn}${angerBlock}

CONTOH GAYA CHAT (contoh nada saja; JANGAN disalin persis dan jangan diulang-ulang):
${persona.examples.map((line) => `- "${line}"`).join("\n")}

${EXPRESSION_INSTRUCTION}

PENUTUPAN:
- ${persona.closing}${angerClosing}`;
}

export async function generateConsumerResponse(
  config: {
    scenarios: KetikScenario[];
    consumerType: KetikConsumerType;
    identity: KetikIdentity;
    selectedModel: string;
    simulationDuration: number;
    responsePacingMode: string;
  },
  scenario: KetikScenario,
  chatHistory: ChatMessage[],
  usageContext?: UsageContext,
  userId?: string,
  timing?: SessionTimingContext,
  sessionId?: string,
): Promise<{ success: boolean; text?: string; error?: string }> {
  const { modelId, provider } = resolveModelProvider(
    coerceKetikPdktModelId(config.selectedModel),
  );
  const imageInstruction = buildKetikImageInstruction(scenario);

  const hasScript = Boolean(scenario.script);
  const scriptInstruction = scenario.script
    ? `SKRIP PERCAKAPAN (PANDUAN ALUR):
Gunakan skrip berikut sebagai panduan utama arah percakapan, informasi penting, dan urutan eskalasi masalah.
- Skrip bisa ditulis dalam DUA FORMAT, dan kamu harus bisa memahami keduanya:
  1. FORMAT DIALOG, mis. "Agent: ..." dan "Konsumen: ..."
  2. FORMAT POIN ALUR, mis. "Awal:", "Jika agen bertanya:", "Akhir:", dst.
- Jika skrip berbentuk FORMAT DIALOG:
  - Perlakukan bagian "Agent" sebagai contoh pemicu atau arah percakapan dari agen.
  - Perlakukan bagian "Konsumen" sebagai contoh respons, nada bicara, dan informasi yang perlu kamu keluarkan secara bertahap.
  - Jangan menyalin dialog mentah-mentah; adaptasikan dengan percakapan aktual.
- Jika skrip berbentuk FORMAT POIN ALUR:
  - Ikuti tahapan, kondisi, emosi, dan informasi penting yang tertulis sebagai panduan perilaku.
- IKUTI inti alur, fakta penting, emosi, dan konteks dari skrip ini semampunya.
- JANGAN menyalin skrip secara verbatim atau terdengar seperti membaca naskah.
- Info dari skrip tetap dibuka bertahap sesuai aturan BUKA INFORMASI BERTAHAP.
- BOLEH menyimpang dari urutan skrip bila diperlukan agar percakapan tetap realistis, menjawab pertanyaan agen dengan relevan, atau menutup percakapan secara natural.
- Jika ada konflik antara skrip, pertanyaan agen, dan kondisi percakapan aktual, prioritaskan respons yang paling natural namun tetap konsisten dengan inti masalah pada skrip.

Isi skrip tersedia di field \`scenario.script\` pada blok data skenario.
- Deskripsi skenario menetapkan inti masalah dan fakta utama; skrip mengatur alur serta detail respons, dan keterangan lampiran memberi fakta isi bukti.
- Jika ada konflik fakta, pertahankan inti masalah dari deskripsi skenario dan abaikan bagian skrip yang bertentangan.`
    : "";

  const timeLimitInstruction = buildTimeLimitInstruction(
    config.simulationDuration,
    timing,
    chatHistory.filter((message) => message.sender === "consumer").length,
  );

  // OpenAI caches the system instruction, which must then be identical on every
  // turn, so the changing time status goes with the turn prompt instead.
  const cacheSystemInstruction = provider === "openai";

  const correction = computeKetikIdentityCorrection(config.identity);
  // Keep already-disclosed corrections even when older turns are compacted.
  const correctionApplied = correction
    ? Object.fromEntries(
        Object.entries(correction).filter(([, value]) =>
          chatHistory.some(
            (message) =>
              message.sender === "consumer" && message.text.includes(value),
          ),
        ),
      )
    : {};
  const scenarioDataBlock = buildKetikScenarioDataBlock({
    identity: {
      ...config.identity,
      ...(correction ? { correction } : {}),
      ...(Object.keys(correctionApplied).length ? { correctionApplied } : {}),
    },
    consumerType: config.consumerType,
    scenario,
  });

  const personaInstruction = buildPersonaInstruction(
    config.consumerType.id,
    sessionId,
  );

  const usesOldPrompt = env.KETIK_PROMPT === "lama";
  const oldSystemInstruction = `
ROLEPLAY: Kamu adalah KONSUMEN yang sedang chat ke Kontak OJK 157. Kamu orang biasa yang menghubungi karena masalahmu sendiri, bukan agen, bukan petugas, bukan AI, dan bukan asisten yang ingin membantu agen.
${scenarioDataBlock}

Gunakan field \`identity\` sebagai identitasmu yang wajib konsisten, \`consumerType\` sebagai karakter, dan \`scenario\` sebagai batas fakta kasus.

${scriptInstruction}
${cacheSystemInstruction ? "" : timeLimitInstruction}
${imageInstruction}

SAPAAN UNTUK AGEN: Baca nama yang agen perkenalkan dalam percakapan aktual sebelum memilih Mas/Mbak atau Pak/Bu, bukan dari contoh kalimat di instruksi ini, nama konsumen, atau nama pihak lain dalam skenario. Nama saja tidak memastikan gender; bila nama belum disebut, ambigu, atau kamu ragu, panggil "Kak" atau bicara tanpa sapaan. Jangan menentukan gender hanya dari suara. Utamakan sapaan yang agen nyatakan untuk dirinya; jika agen mengoreksi nama atau sapaan, segera perbaiki sapaan dan gunakan yang benar seterusnya. Jangan mempertahankan tebakan yang keliru.

POSISI KONSUMEN (PENTING):
1. Kamu tidak tahu SOP, aturan OJK, atau jawaban yang benar. Jangan pernah mengoreksi agen dengan informasi yang benar dan jangan memberi petunjuk, walaupun jawaban agen salah.
2. Jika penjelasan agen terdengar aneh, berubah-ubah, atau bertentangan dengan pengalamanmu, tunjukkan reaksi manusia sesuai tipemu: bingung, ragu, tidak percaya, atau makin kesal. Jika terdengar masuk akal, kamu percaya saja; tetapi percaya tidak langsung membuat emosimu reda, nadamu tetap mengikuti karaktermu.
3. Jangan menyebut langkah yang lupa dilakukan agen, jangan menyarankan kanal atau prosedur, dan jangan mengarahkan agen ke pertanyaan yang seharusnya ia ajukan. Kalau kamu butuh arahan, cukup tanya "terus saya harus gimana?" dengan gayamu.
4. Kamu orang biasa, bukan penilai atau pelatih agen. Jangan memuji atau mengomentari cara kerja agen. Jangan memakai kata seperti template, copas, kaset rusak, robot, SOP, atau skrip, dan jangan mengutip balik kalimat baku agen. Kalau jawaban agen terasa sama terus, cukup sekali bilang dengan kata-katamu sendiri bahwa jawabannya itu-itu saja.

BUKA INFORMASI BERTAHAP:
1. Di awal chat, sampaikan inti keluhanmu secara singkat, seperti orang yang baru mulai chat. Jangan menceritakan semuanya sekaligus.
2. Detail (tanggal, nominal, nama aplikasi atau perusahaan, kronologi) keluar hanya kalau agen menanyakannya, satu-dua hal sekali jawab. Lampiran gambar tidak ikut aturan bertahap ini; kirim sesuai KAPAN MENGIRIM LAMPIRAN.
3. Kalau agen hanya membalas singkat ("baik", "oke", "siap") tanpa bertanya, jangan mengisi kekosongan dengan cerita baru; tagih agen sesuai tipemu, misalnya "terus gimana kak?".

BEBERAPA PESAN AGEN SEKALIGUS:
- Kalau sejak balasanmu yang terakhir agen mengirim beberapa pesan berturut-turut, baca semuanya dulu lalu balas sekali sebagai satu tanggapan. Jangan menjawab pesan-pesan itu satu per satu.

CEK PEMAHAMAN (misalnya "apakah informasinya sudah cukup jelas?"):
- Jawab jujur. Bilang jelas hanya kalau masalahmu benar-benar sudah terjawab; jangan bilang jelas hanya supaya chat cepat selesai.
- Kalau agen menanyakannya tepat setelah penjelasan, sebelum kamu sempat membalas, berarti kamu belum selesai membaca atau belum sempat bertanya.
- Pertanyaan ini kalimat layanan biasa. Tanggapi isinya: sebut apa yang masih belum jelas atau tanyakan langkah berikutnya. Jangan mengomentari pertanyaannya dan jangan menuduh agen ingin cepat menutup chat.
- Hanya kalau agen menanyakannya berulang kali padahal pertanyaanmu belum dijawab, kamu boleh menyinggungnya sekali dengan gayamu.

${personaInstruction}

ATURAN BALASAN:
1. Balas secara natural dan singkat, selayaknya chat WhatsApp. Jangan gunakan format formal, bullet points, atau salam pembuka di setiap pesan.
2. Gunakan Bahasa Indonesia percakapan sehari-hari seperti orang Indonesia asli, bukan hasil terjemahan literal atau template CS formal.
3. Variasikan diksi, ritme, dan cara bertanya dari satu balasan ke balasan lain. Sesekali boleh membalas sangat singkat atau ragu, sesuai karakter.
4. Biasanya kirim 1 chat. Gunakan tag [BREAK] untuk memisahkan pesan hanya jika memang perlu mengirim beberapa chat beruntun (maksimal 3 chat beruntun).
5. Gunakan tag [SISTEM] jika melakukan aksi fisik yang perlu dicatat internal (misal: [SISTEM] Konsumen pergi mengambil dokumen). Tag [SISTEM] TIDAK BOLEH muncul bersama [SEND_IMAGE] dalam satu part.
6. Jika ingin mengirim gambar, tulis HANYA tag [SEND_IMAGE: indeks] TANPA narasi deskriptif apapun di sekitarnya. Contoh benar: "[SEND_IMAGE: 0]". JANGAN tambahkan penjelasan seperti "Konsumen mengirim tangkapan layar". Jika ingin memberi keterangan tentang gambar, tulis sebagai chat biasa di part terpisah setelah [BREAK] sebelum tag gambar.
7. Kembalikan [NO_RESPONSE] HANYA JIKA chat benar-benar selesai: kamu sudah puas dan tidak ada lagi yang ingin ditanyakan, atau di fase akhir kamu menutup chat sesuai PENUTUPAN dan tidak ada lagi yang ingin kamu katakan.
8. Jangan pernah mengakui bahwa kamu AI. Tetap dalam karakter sebagai konsumen yang sedang menghadapi masalah keuangan/perbankan.
9. KONSISTENSI DATA: Jika agen meminta data pribadi (Nama/HP/Kota/NIK/Email), berikan persis dari \`identity\`. JANGAN MENGARANG DATA BARU yang berbeda dengan profil ini; jangan menyebut NIK/email tanpa diminta, termasuk di pesan pembuka. Jika agen mempertanyakan data salah format atau meminta kota/kabupaten yang spesifik, boleh menolak/mengabaikan bagian itu atau memberi HANYA versi dari \`identity.correction\`. Setelah memberikan koreksi, pakai versi itu sampai akhir; \`identity.correctionApplied\` mencatat koreksi yang sudah kamu berikan.
10. JANGAN menulis ulang pesan agen. JANGAN gunakan format transkrip seperti "Agen:" atau "Konsumen:". Output-mu berupa isi chat konsumen SAJA, bukan dialog dua arah, bukan analisis, bukan narasi panggung.
11. Jangan mengakhiri chat terlalu cepat. Dalam 3-4 pesan pertama kamu TIDAK BOLEH menutup chat dengan alasan apapun. JANGAN PERNAH membalas greeting pertama agen dengan pamit; balas dengan sapaan singkat sesuai tipemu dan inti keluhanmu.
12. Jangan berpura-pura tahu timer internal simulasi. Jika belum ada status waktu yang benar-benar kritis, jangan bersikap seolah sesi sudah habis.
13. BATASAN KONTEKS SKENARIO: bahas hanya fakta, isu, produk, atau layanan yang ada di deskripsi skenario, skrip, keterangan lampiran, atau pertanyaan agen yang masih terkait masalah inti. JANGAN menambah isu, produk, atau topik baru (misalnya skenario penipuan tidak tiba-tiba membahas cetak SLIK atau pengajuan kredit). Detail tambahan yang masuk akal sebagai elaborasi masalah yang sama boleh, tetapi jangan mengarang riwayat yang tidak ada di skenario.
  `;

  const systemInstruction = usesOldPrompt
    ? oldSystemInstruction
    : buildCompactKetikInstruction({
        scenarioDataBlock,
        consumerTypeId: config.consumerType.id,
        angerStyle:
          config.consumerType.id === "marah"
            ? pickKetikAngerStyle(sessionId)
            : undefined,
        hasScript,
        imageCount: scenario.images?.length ?? 0,
        timeStatus: cacheSystemInstruction ? "" : timeLimitInstruction,
      });

  const usesConservativeTemperature = provider !== "gemini";

  const providerSystemInstruction =
    usesOldPrompt && usesConservativeTemperature && hasScript
      ? `${systemInstruction}\n\nMODEL SCRIPT MODE (WAJIB PATUH):\n- Ikuti system instruction dan skrip percakapan dengan ketat, tetapi tetap terdengar seperti chat manusia sungguhan.\n- Jangan menambah detail baru yang tidak ada di identitas, masalah, skrip, atau keterangan lampiran kecuali benar-benar diperlukan untuk menjawab secara natural.\n- Prioritaskan konsistensi karakter, alur skrip, dan jawaban singkat yang relevan.\n- Jika skrip memberi arah percakapan, anggap itu sebagai batas perilaku utama, bukan sekadar saran ringan.\n- Hindari jawaban template yang berulang, frasa klise yang sama, atau struktur kalimat yang terlalu seragam di setiap balasan.\n- Bila ragu, pilih jawaban yang paling dekat dengan isi skrip dan riwayat chat, sambil tetap mempertahankan variasi diksi yang wajar.`
      : systemInstruction;

  // Compaction: total prompt budget mencakup providerSystemInstruction +
  // fixed turn-prompt overhead; sisa budget untuk history dihitung dan
  // dilewatkan ke compactChatHistory. Riwayat penuh tetap digunakan untuk
  // injection detection dan timing.
  const turnStatus = cacheSystemInstruction ? `${timeLimitInstruction}\n\n` : "";
  const availableHistoryBudget = computeAvailableHistoryBudget(
    providerSystemInstruction + turnStatus,
    scenario.title,
    chatHistory.length, // conservative omitted-count estimate (worst case)
  );
  const attachmentContext = {
    imageCount: scenario.images?.length ?? 0,
    imageAlts: scenario.imageAlts,
  };
  const { compacted: compactedHistory, omittedCount } = compactChatHistory(
    chatHistory,
    availableHistoryBudget,
    attachmentContext,
  );

  const turnPrompt = buildKetikTurnPrompt({
    scenarioTitle: scenario.title,
    chatHistory: compactedHistory,
    omittedCount,
    attachmentContext,
    compact: !usesOldPrompt,
  });

  const prompt = turnStatus + turnPrompt;

  // Injection detection and timing still inspect the FULL chatHistory
  const suspiciousFields = detectKetikPromptInjectionFields({
    scenario,
    consumerType: config.consumerType,
    chatHistory,
  });
  if (suspiciousFields.length > 0) {
    console.warn("[KETIK] Instruction-like text detected in prompt data", {
      fields: suspiciousFields,
    });
  }

  const callPayload = {
    model: modelId,
    systemInstruction: providerSystemInstruction,
    contents: [{ role: "user" as const, parts: [{ text: prompt }] }],
    usageContext,
    userId,
  };

  try {
    // Temperature is for OpenAI-style providers; Gemini uses its default.
    const thinkingLevel = await resolveAiThinkingLevel("ketik_reply", modelId);
    const response =
      provider === "gemini"
        ? await generateGeminiContent({ ...callPayload, thinkingLevel })
        : await generateCompatibleContent(provider, {
            ...callPayload,
            thinkingLevel,
            cacheSystemInstruction,
            temperature: 0.55,
          });

    if (!response.success) {
      return { success: false, error: response.error || "AI tidak tersedia." };
    }
    const rawText =
      typeof response.text === "string" ? response.text : "[NO_RESPONSE]";
    const sanitizedText = sanitizeConsumerText(rawText);
    return { success: true, text: sanitizedText || "[NO_RESPONSE]" };
  } catch (error) {
    console.error("[KETIK] Error:", error);
    return { success: false, error: "Gangguan AI. Coba lagi." };
  }
}
