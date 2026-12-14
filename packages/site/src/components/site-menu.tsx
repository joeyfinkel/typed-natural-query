import { Link } from '@tanstack/react-router';

import { useEffect, useRef, useState } from 'react';

import navigation from '../generated/navigation.json';

import { ArrowUpRightIcon } from './arrow-up-right-icon';

import { MenuIcon } from './menu-icon';

export function SiteMenu() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 768px)');

    function closeOnDesktop() {
      if (desktop.matches) {
        dialog.current?.close();
        setIsOpen(false);
      }
    }

    desktop.addEventListener('change', closeOnDesktop);

    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, []);

  function openMenu() {
    dialog.current?.showModal();
    setIsOpen(true);
  }

  function closeMenu() {
    dialog.current?.close();
    setIsOpen(false);
  }

  return (
    <>
      <button
        type="button"
        className="site-menu-trigger"
        aria-label="Open navigation"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={openMenu}
      >
        <MenuIcon />
      </button>
      <dialog
        ref={dialog}
        className="site-menu"
        aria-labelledby="site-menu-title"
        onClose={() => setIsOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            closeMenu();
          }
        }}
      >
        <div className="site-menu-content">
          <div className="site-menu-heading">
            <h2 id="site-menu-title">Navigation</h2>
            <button type="button" aria-label="Close navigation" onClick={closeMenu}>
              <MenuIcon isOpen />
            </button>
          </div>
          <nav aria-label="Site navigation">
            <Link to="/" activeOptions={{ exact: true, includeHash: true }} onClick={closeMenu}>
              Home
            </Link>
            <Link to="/" hash="the-idea" activeOptions={{ exact: true, includeHash: true }} onClick={closeMenu}>
              The idea
            </Link>
            <Link to="/docs/v0/$slug" params={{ slug: 'getting-started' }} onClick={closeMenu}>
              Get started <ArrowUpRightIcon />
            </Link>
            <a href="https://github.com/joeyfinkel/typed-natural-query" onClick={closeMenu}>
              GitHub <ArrowUpRightIcon />
            </a>
          </nav>
          <div className="site-menu-section">
            DOCUMENTATION <span>v0.3</span>
          </div>
          <nav aria-label="Documentation navigation">
            {navigation.map((page) => (
              <Link
                key={page.slug}
                to="/docs/v0/$slug"
                params={{ slug: page.slug }}
                onClick={closeMenu}
                activeProps={{ className: 'active' }}
              >
                {page.title}
              </Link>
            ))}
          </nav>
        </div>
      </dialog>
    </>
  );
}
