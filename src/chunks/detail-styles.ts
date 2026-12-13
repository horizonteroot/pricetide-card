export const css = `
  .ap {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .a {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding: 4px 10px;
    border-radius: 10px;
    background: rgba(56, 189, 248, 0.08);
  }
  .a ha-icon {
    flex: none;
    color: var(--win);
    --mdc-icon-size: 20px;
  }
  .a div {
    flex: 1;
    min-width: 0;
  }
  .a b,
  .a span {
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .a span {
    font-size: 12px;
    color: var(--fg2);
  }
  .a .am {
    flex: none;
    text-align: right;
  }
  .a .am b {
    font-size: 12px;
    color: var(--x0);
  }
  .a .am .fr {
    color: var(--sun);
  }
  .btn {
    flex: none;
    min-height: 32px;
    margin: 0;
    padding: 0 10px;
    border: 1px solid var(--bd);
    border-radius: 8px;
    background: none;
    color: var(--fg);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
  }
  .btn:focus-visible {
    outline: 2px solid var(--win);
  }
  .narrow .btn {
    min-height: 44px;
  }
  .fold {
    content-visibility: auto;
  }
  .av {
    font-size: 12px;
    color: var(--fg2);
  }
  .av b {
    color: var(--x4);
    font-weight: 600;
  }
  .sm {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
    gap: 8px;
  }
  .sm div {
    padding: 8px 10px;
    border: 1px solid var(--bd);
    border-radius: 10px;
  }
  .sm i,
  .sm span {
    display: block;
    font-style: normal;
    font-size: 11px;
    color: var(--fg2);
  }
  .sm b {
    font-size: 18px;
    font-weight: 600;
  }
`;
