import { useEffect, useState, type ReactNode } from 'react';

import {
  CHROME_CSS,
  PANEL_CSS,
  DevtoolsClose,
  DevtoolsPanel,
  DevtoolsPanelContent,
  DevtoolsPanelRoot,
  DevtoolsProvider,
  DevtoolsShadowHost,
  DevtoolsTrigger,
  type PanelStateOptions,
} from '@jfdevelops/devtools-kit-react';

import { enableQueryDevtools, type QueryDevtoolsStore } from 'typed-natural-query/devtools';

import { queryTabs } from './tabs.js';

// Importing this development inspector opts the browser into capture before its React tree mounts.
enableQueryDevtools();
const styles = `${CHROME_CSS}\n${PANEL_CSS}\n.tnq-queries{padding:12px}.tnq-query{border-bottom:1px solid #475569;padding:8px 0}.tnq-query h3{font-size:13px}.tnq-query small{font-weight:400;opacity:.7}.tnq-query pre{white-space:pre-wrap;overflow-wrap:anywhere}.tnq-query details{padding:6px 0}.tnq-query dd{margin-left:12px}`;

export interface QueryDevtoolsProps extends PanelStateOptions {
  /** Optional application tree; queries outside it are discovered in the same browser runtime too. */
  children?: ReactNode;
  /** Use an explicitly isolated store instead of the shared browser store. */
  store?: QueryDevtoolsStore;
  /** Control panel visibility. Observation is configured on the store and starts when the inspector module is imported. */
  enabled?: boolean;
  /** Optional portal placement; defaults to document.body after mounting. */
  container?: HTMLElement;
  /** CSP nonce applied to the kit's shadow-root stylesheet. */
  nonce?: string;
}

/**
 * Inspect discovered queries using the jfdevelops devtools kit's provider, shadow host, panel, and built-in tabs.
 * @param props - Optional application children, isolated store, panel state, and host settings.
 */
export function QueryDevtools({ children, store = enableQueryDevtools(), enabled = store.isEnabled, ...props }: QueryDevtoolsProps) {
  return (
    <>
      {children}
      {enabled ? <Inspector store={store} {...props} /> : null}
    </>
  );
}

function Inspector({
  store,
  container,
  nonce,
  ...panel
}: Omit<QueryDevtoolsProps, 'children' | 'enabled' | 'store'> & { store: QueryDevtoolsStore }) {
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setHost(container ?? document.body);
  }, [container]);

  return (
    <DevtoolsProvider client={store.client}>
      <DevtoolsShadowHost container={host} css={styles} {...(nonce === undefined ? {} : { nonce })}>
        <DevtoolsPanelRoot {...panel}>
          <div className="dtk-chrome">
            <DevtoolsTrigger className="dtk-chrome__toggle">Query devtools</DevtoolsTrigger>
            <DevtoolsPanelContent className="dtk-chrome__panel" aria-label="Query devtools">
              <div className="dtk-chrome__header">
                <span>typed-natural-query</span>
                <button type="button" onClick={() => store.clear()}>
                  Clear history
                </button>
                <DevtoolsClose aria-label="Close query devtools">×</DevtoolsClose>
              </div>
              <div className="dtk-chrome__slot">
                <DevtoolsPanel tabs={queryTabs} injectStyles={false} />
              </div>
            </DevtoolsPanelContent>
          </div>
        </DevtoolsPanelRoot>
      </DevtoolsShadowHost>
    </DevtoolsProvider>
  );
}
