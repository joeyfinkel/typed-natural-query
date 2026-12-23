import { useRef, useState } from 'react';

export function IntroductionVideo() {
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  return (
    <div className="video-frame">
      <video
        ref={video}
        controls
        playsInline
        preload="none"
        poster="/media/introduction-poster.jpg"
        width={1920}
        height={1080}
        aria-label="Introduction to typed-natural-query"
        onPlay={() => setStarted(true)}
      >
        <source src="/introduction.mp4" type="video/mp4" />
        <track kind="captions" src="/media/introduction.vtt" srcLang="en" label="English" />
      </video>
      {started ? null : (
        <button
          type="button"
          className="video-play"
          onClick={() => {
            video.current?.focus();
            void video.current?.play();
          }}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 2.5v11l9-5.5z" fill="currentColor" />
          </svg>
          Watch the introduction
          <span>1:47</span>
        </button>
      )}
    </div>
  );
}
