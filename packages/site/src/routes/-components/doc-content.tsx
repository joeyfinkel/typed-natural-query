import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import type { FocusEvent, MouseEvent, PointerEvent } from 'react';

import { createPortal } from 'react-dom';

interface TypeInfo {
  anchor: HTMLElement;
  html: string;
}

export function DocContent({ html }: { html: string }) {
  const [info, setInfo] = useState<TypeInfo | null>(null);
  const [position, setPosition] = useState({ left: 16, top: 16 });
  const [copyStatus, setCopyStatus] = useState('');
  const content = useRef<HTMLDivElement>(null);
  const tooltip = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const copiedButton = useRef<HTMLButtonElement | null>(null);
  const tooltipId = useId();

  function cancelClose() {
    clearTimeout(closeTimer.current);
  }

  function closeSoon() {
    if (info?.anchor.contains(document.activeElement)) {
      return;
    }

    cancelClose();
    closeTimer.current = setTimeout(() => setInfo(null), 150);
  }

  function showType(target: EventTarget | null) {
    const anchor = target instanceof Element ? target.closest('.twoslash-hover') : null;
    const popup = anchor?.querySelector('.twoslash-popup-container');

    if (anchor instanceof HTMLElement && popup && content.current?.contains(anchor)) {
      cancelClose();
      setInfo((current) => (current?.anchor === anchor ? current : { anchor, html: popup.innerHTML }));
    }
  }

  function showOnHover(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'mouse') {
      showType(event.target);
    }
  }

  function showOnFocus(event: FocusEvent<HTMLDivElement>) {
    showType(event.target);
  }

  async function handleClick(event: MouseEvent<HTMLDivElement>) {
    showType(event.target);
    const button = event.target instanceof Element ? event.target.closest('[data-copy-code]') : null;
    const code = button?.closest('.code-block')?.querySelector('pre > code')?.cloneNode(true);

    if (!(button instanceof HTMLButtonElement) || !(code instanceof HTMLElement)) {
      return;
    }

    code.querySelectorAll('.twoslash-popup-container, .twoslash-query-line').forEach((element) => element.remove());

    try {
      await navigator.clipboard.writeText(code.textContent ?? '');

      if (copiedButton.current) {
        copiedButton.current.textContent = 'Copy';
      }

      copiedButton.current = button;
      button.textContent = 'Copied';
      setCopyStatus('Code copied to clipboard.');
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => {
        button.textContent = 'Copy';
        setCopyStatus('');
      }, 2000);
    } catch {
      setCopyStatus('Could not copy. You can select and copy the code directly.');
    }
  }

  useLayoutEffect(() => {
    if (!info || !tooltip.current) {
      return;
    }

    function updatePosition() {
      if (!info || !tooltip.current) {
        return;
      }

      const bounds = info.anchor.getBoundingClientRect();
      const width = tooltip.current.offsetWidth;
      const height = tooltip.current.offsetHeight;
      const left = Math.min(Math.max(16, bounds.left), window.innerWidth - width - 16);
      const top = bounds.bottom + height + 12 < window.innerHeight - 16 ? bounds.bottom + 12 : Math.max(16, bounds.top - height - 12);
      setPosition((current) => (current.left === left && current.top === top ? current : { left, top }));
    }

    updatePosition();
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    info.anchor.setAttribute('aria-describedby', tooltipId);

    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
      info.anchor.removeAttribute('aria-describedby');
    };
  }, [info, tooltipId]);

  useEffect(() => {
    function dismissOutside(event: globalThis.PointerEvent) {
      if (event.target instanceof Element && !event.target.closest('.twoslash-hover') && !tooltip.current?.contains(event.target)) {
        setInfo(null);
      }
    }

    window.addEventListener('pointerdown', dismissOutside);

    return () => {
      window.removeEventListener('pointerdown', dismissOutside);
      clearTimeout(closeTimer.current);
      clearTimeout(copyTimer.current);
    };
  }, []);

  return (
    <>
      <div
        ref={content}
        onPointerOver={showOnHover}
        onPointerOut={closeSoon}
        onFocus={showOnFocus}
        onBlur={closeSoon}
        onClick={handleClick}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setInfo(null);
          }
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <span className="sr-only" role="status">
        {copyStatus}
      </span>
      {info
        ? createPortal(
            <div
              ref={tooltip}
              id={tooltipId}
              role="tooltip"
              className="code-type-tooltip not-prose not-fumadocs-codeblock"
              style={position}
              onPointerEnter={cancelClose}
              onPointerLeave={closeSoon}
              dangerouslySetInnerHTML={{ __html: info.html }}
            />,
            document.body,
          )
        : null}
    </>
  );
}
