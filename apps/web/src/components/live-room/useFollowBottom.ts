import { useLayoutEffect, useRef, useState } from "react";

const BOTTOM_SLACK_PX = 90;

/**
 * Each viewer scrolls on their own; new content (`change`) pulls the view down
 * only while they are at the bottom.
 */
export function useFollowBottom(change: unknown) {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);

  const toBottom = () => {
    const element = scroller.current;
    if (element) element.scrollTop = element.scrollHeight;
  };
  useLayoutEffect(() => {
    if (atBottom) toBottom();
  }, [change, atBottom]);
  // A second participant beside this one, a rotated phone or a loaded image
  // changes the height without new content.
  useLayoutEffect(() => {
    if (!atBottom || !scroller.current || !content.current) return;
    const observer = new ResizeObserver(toBottom);
    observer.observe(scroller.current);
    observer.observe(content.current);
    return () => observer.disconnect();
  }, [atBottom]);

  return {
    scroller,
    content,
    atBottom,
    onScroll: () => {
      const element = scroller.current;
      if (!element) return;
      const { scrollHeight, scrollTop, clientHeight } = element;
      setAtBottom(scrollHeight - scrollTop - clientHeight < BOTTOM_SLACK_PX);
    },
    follow: () => {
      toBottom();
      setAtBottom(true);
    },
  };
}
