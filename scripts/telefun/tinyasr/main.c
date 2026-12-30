#include <stdio.h>
#include "tinyasr.h"

static void drain(tinyasr_file *file) {
  const char *words;
  while ((words = tinyasr_file_next(file))) puts(words);
}

int main(void) {
  char error[512] = {0};
  tinyasr_models *models = tinyasr_load_file("id", "vad", error, sizeof error);
  if (!models) return 1;
  tinyasr_set_threads(models, 1);
  tinyasr_file *file = tinyasr_file_new(models, "id", 4, error, sizeof error);
  if (!file) return 2;
  float samples[16000];
  size_t count;
  while ((count = fread(samples, sizeof(float), 16000, stdin))) {
    tinyasr_file_push(file, samples, count);
    drain(file);
  }
  tinyasr_file_finish(file);
  drain(file);
  tinyasr_file_free(file);
  tinyasr_free(models);
  return ferror(stdin) || ferror(stdout);
}
