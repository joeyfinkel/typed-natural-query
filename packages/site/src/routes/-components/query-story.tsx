import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { cn } from '../../lib/cn';

import { products, stages } from './query-demo';

export function QueryStory() {
  const [active, setActive] = useState(0);
  const story = useRef<HTMLElement>(null);
  const stage = stages[active] ?? stages[0]!;
  const matches = new Set(stage.run().map((item) => item.id));

  function selectStep(index: number) {
    setActive(index);

    if (window.matchMedia('(max-width: 760px)').matches && story.current) {
      const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--site-header-height'));
      const start = window.scrollY + story.current.getBoundingClientRect().top - header;
      const distance = story.current.offsetHeight - window.innerHeight + header;
      window.scrollTo({ top: start + distance * ((index + 0.15) / stages.length), behavior: 'instant' });
    }
  }

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 761px)');
    let frame = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (desktop.matches && entry.isIntersecting && entry.target instanceof HTMLElement) {
            setActive(Number(entry.target.dataset.step));
          }
        }
      },
      { rootMargin: '-30% 0px -40% 0px' },
    );

    function updateMobileStep() {
      frame = 0;

      if (desktop.matches || !story.current) {
        return;
      }

      const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--site-header-height'));
      const distance = story.current.offsetHeight - window.innerHeight + header;
      const progress = (header - story.current.getBoundingClientRect().top) / Math.max(1, distance);
      setActive(Math.min(stages.length - 1, Math.max(0, Math.floor(progress * stages.length))));
    }

    function queueMobileStep() {
      if (!desktop.matches && !frame) {
        frame = window.requestAnimationFrame(updateMobileStep);
      }
    }

    function observeSteps() {
      observer.disconnect();

      if (desktop.matches) {
        story.current?.querySelectorAll('[data-step]').forEach((element) => observer.observe(element));
      } else {
        updateMobileStep();
      }
    }

    observeSteps();
    desktop.addEventListener('change', observeSteps);
    window.addEventListener('scroll', queueMobileStep, { passive: true });
    window.addEventListener('resize', observeSteps);

    return () => {
      observer.disconnect();
      desktop.removeEventListener('change', observeSteps);
      window.removeEventListener('scroll', queueMobileStep);
      window.removeEventListener('resize', observeSteps);
      window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <section
      ref={story}
      className="query-story"
      aria-label="Build a query as you scroll"
      style={{ '--story-steps': stages.length } as CSSProperties}
    >
      <div className="story-steps">
        {stages.map((item, index) => (
          <article key={item.title} data-step={index} className="story-step">
            <span className="step-number">0{index + 1} / 04</span>
            <h3>{item.title}</h3>
            <p>{item.description}</p>
            <button type="button" className="step-button" aria-pressed={active === index} onClick={() => selectStep(index)}>
              Show this step
            </button>
          </article>
        ))}
      </div>
      <div className="demo-sticky">
        <div className="mobile-story-heading">
          <div className="mobile-story-progress">
            <span className="step-number">
              {String(active + 1).padStart(2, '0')} / {String(stages.length).padStart(2, '0')} · SCROLL TO BUILD
            </span>
            <div aria-label="Demo steps">
              {stages.map((item, index) => (
                <button
                  type="button"
                  key={item.title}
                  aria-label={`Go to step ${index + 1}`}
                  aria-pressed={active === index}
                  onClick={() => selectStep(index)}
                />
              ))}
            </div>
          </div>
          <h3>{stage.title}</h3>
          <p>{stage.description}</p>
        </div>
        <div className="demo-window">
          <div className="window-bar">
            <span className="window-dots">● ● ●</span>
            <span>collection.ts</span>
            <span className="live-label">● LIVE QUERY</span>
          </div>
          <div className="demo-code">
            <span className="code-label">{stage.label}</span>
            <pre>
              <code>
                <span className="demo-setup">
                  {'const query = createQuery({ collection: products, extras: { inStock: (p) => p.stock > 0 } });\n\n'}
                </span>
                <span className="green">{stage.code}</span>
              </code>
            </pre>
            <div className="demo-type">✓ {stage.type}</div>
          </div>
          <div className="collection-heading">
            <span>THE COLLECTION</span>
            <span>
              {matches.size} / {products.length} matching
            </span>
          </div>
          <div className="product-list">
            {products.map((product) => (
              <div key={product.id} className={cn('product-row', { excluded: !matches.has(product.id) })}>
                <span className="product-symbol">{product.symbol}</span>
                <span className="product-name">
                  {product.name}
                  <small>
                    {product.category} · {product.stock > 0 ? 'In stock' : 'Sold out'}
                  </small>
                </span>
                <span>${product.price}</span>
              </div>
            ))}
          </div>
          <div className="result-line" aria-live="polite">
            <span>RETURN</span>
            <code>{stage.result}</code>
          </div>
        </div>
        <p className="demo-caption">Real results from typed-natural-query. No simulated filtering.</p>
      </div>
    </section>
  );
}
