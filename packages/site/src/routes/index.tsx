import { createFileRoute, Link } from '@tanstack/react-router';

import { pageHead } from '../lib/seo';

import { usePackageVersion } from '../lib/package-version';

import { IntroductionVideo } from './-components/introduction-video';

import { QueryStory } from './-components/query-story';

export const Route = createFileRoute('/')({
  component: Home,
  head: () =>
    pageHead(
      'typed-natural-query — Queries that read like you think',
      'Write readable collection queries with incremental TypeScript checking, inferred results, typed parameters, and your own domain vocabulary.',
      '/',
    ),
});

function Home() {
  const version = usePackageVersion();

  return (
    <main id="main-content" className="landing">
      <section className="hero">
        <div className="eyebrow">
          <span className="status-dot" />A LITTLE LANGUAGE FOR YOUR COLLECTIONS
        </div>
        <h1>
          Queries that read
          <br />
          like <em>you think.</em>
        </h1>
        <p className="hero-copy">Your data. Your vocabulary. A query language that feels natural, with TypeScript checking every word.</p>
        <div className="hero-actions">
          <Link className="primary-link" to="/docs/v0/$slug" params={{ slug: 'getting-started' }}>
            Start building
          </Link>
          <a className="quiet-link" href="#watch">
            See it in motion ↓
          </a>
        </div>
        <div className="install-line">
          <span>$</span>npm i typed-natural-query<span className="install-note">experimental{version ? ` · v${version}` : null}</span>
        </div>
        <div className="hero-code">
          <span className="code-label">A SENTENCE. A TYPE-CHECKED QUERY.</span>
          <code>
            <span className="muted">query(</span>
            <span className="green">'where inStock and price &gt; $minimum select name, price'</span>
            <span className="muted">
              , {'{'} where: {'{'} minimum:{' '}
            </span>
            <span className="green">100</span>
            <span className="muted">
              {'}'} {'}'});
            </span>
          </code>
          <span className="type-pill">↳ {'{ name: string; price: number }[]'}</span>
        </div>
        <div className="hero-bottom">
          <span>READABLE BY DESIGN</span>
          <span>CHECKED AS YOU TYPE</span>
          <span>EXECUTED ON YOUR DATA</span>
        </div>
      </section>
      <section id="watch" className="video-intro" aria-labelledby="watch-heading">
        <div className="eyebrow">SEE IT IN MOTION</div>
        <h2 id="watch-heading">
          From an array <em>to an answer.</em>
        </h2>
        <IntroductionVideo />
      </section>
      <section id="the-idea" className="story-intro">
        <div className="eyebrow">FROM COLLECTION TO CONVERSATION</div>
        <h2>
          Watch a query
          <br />
          <em>find its words.</em>
        </h2>
        <p>Scroll to turn a shelf of products into exactly what you're looking for.</p>
      </section>
      <QueryStory />
      <section className="features">
        <div className="eyebrow">SMALL STRINGS. A LOT GOING ON.</div>
        <h2>
          It reads naturally.
          <br />
          It thinks <em>in types.</em>
        </h2>
        <Link className="quiet-link" to="/docs/v0/$slug" params={{ slug: 'type-safety' }}>
          Explore the inferred types
        </Link>
        <div className="feature-grid">
          <article>
            <span>01 / VOCABULARY</span>
            <h3>Your collection sets the language.</h3>
            <p>
              Fields, operators, and literal values follow your item type. Register predicates like <code>inStock</code> to give your domain
              a name.
            </p>
            <code className="feature-code">"where inStock and category = 'audio'"</code>
          </article>
          <article>
            <span>02 / PARAMETERS</span>
            <h3>Dynamic values. Checked arguments.</h3>
            <p>
              Use <code>$minimum</code> in a numeric comparison and the call requires a number. Referenced parameters determine the
              namespaced options object.
            </p>
            <code className="feature-code">
              {'{ where: { minimum: 100 } }'} <b>✓ number</b>
            </code>
          </article>
          <article>
            <span>03 / RESULTS</span>
            <h3>The sentence shapes the result.</h3>
            <p>Find all matches, take the first, or ask whether any exist. The expression determines the return type.</p>
            <code className="feature-code">
              all → Product[]
              <br />
              first → Product | undefined
              <br />
              any / none → boolean
            </code>
          </article>
        </div>
      </section>
      <section className="closing">
        <span className="eyebrow">MAKE YOUR NEXT QUERY A SENTENCE.</span>
        <h2>
          Bring a collection.
          <br />
          <em>Find your words.</em>
        </h2>
        <Link className="primary-link" to="/docs/v0/$slug" params={{ slug: 'getting-started' }}>
          Get started
        </Link>
        <p>A working query in a few lines. Start with the guide.</p>
      </section>
    </main>
  );
}
