// Performance rules: only transform and opacity are ever animated, there are
// no filters, shadows or gradients, and every colour is a plain hex/rgba value.
export const styles = `
  :host {
    display: block;
    height: 100%;
    contain: layout paint style;
    --l0: #34d399;
    --l1: #a3e635;
    --l2: #fbbf24;
    --l3: #fb923c;
    --l4: #f87171;
    --x0: #34d399;
    --x1: #a3e635;
    --x2: #fbbf24;
    --x3: #fb923c;
    --x4: #f87171;
    --t0: rgba(52, 211, 153, 0.12);
    --t1: rgba(163, 230, 53, 0.12);
    --t2: rgba(251, 191, 36, 0.12);
    --t3: rgba(251, 146, 60, 0.12);
    --t4: rgba(248, 113, 113, 0.12);
    --sun: #fbbf24;
    --win: #38bdf8;
    --inj: #c4b5fd;
    --fg: var(--primary-text-color, #f2f4f7);
    --fg2: var(--secondary-text-color, #a0a8b5);
    --bd: var(--divider-color, rgba(255, 255, 255, 0.08));
    --bg: var(--ha-card-background, var(--card-background-color, #141a2b));
  }
  :host([light]) {
    --x0: #047857;
    --x1: #3f6212;
    --x2: #92400e;
    --x3: #9a3412;
    --x4: #b42318;
    --inj: #7c3aed;
    --win: #0369a1;
  }
  ha-card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    box-sizing: border-box;
    height: 100%;
    padding: 16px;
    overflow: hidden;
    color: var(--fg);
    background: var(--bg);
    border: 1px solid var(--bd);
    border-radius: 14px;
    font-size: 14px;
    line-height: 1.3;
    font-variant-numeric: tabular-nums;
  }
  ha-card.full {
    border-radius: 18px;
  }
  .l0 {
    --c: var(--l0);
    --tc: var(--t0);
    --xc: var(--x0);
  }
  .l1 {
    --c: var(--l1);
    --tc: var(--t1);
    --xc: var(--x1);
  }
  .l2 {
    --c: var(--l2);
    --tc: var(--t2);
    --xc: var(--x2);
  }
  .l3 {
    --c: var(--l3);
    --tc: var(--t3);
    --xc: var(--x3);
  }
  .l4 {
    --c: var(--l4);
    --tc: var(--t4);
    --xc: var(--x4);
  }
  .hd {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }
  .bub {
    flex: none;
    box-sizing: border-box;
    min-width: 88px;
    padding: 8px 12px;
    border-radius: 14px;
    background: var(--tc, rgba(160, 168, 181, 0.12));
    text-align: center;
  }
  .bub b {
    display: block;
    font-size: 24px;
    font-weight: 600;
    line-height: 1.15;
    color: var(--xc, var(--fg));
  }
  .bub span {
    font-size: 11px;
    color: var(--fg2);
  }
  .tr {
    display: inline-block;
    margin-left: 5px;
    border: 4px solid transparent;
    border-top: 0;
    border-bottom: 6px solid var(--x4);
  }
  .tr.dn {
    border-bottom-color: var(--x0);
    transform: rotate(180deg);
  }
  .tr.eq {
    border: 0;
    width: 8px;
    height: 2px;
    background: var(--fg2);
    vertical-align: middle;
  }
  .ph {
    min-width: 0;
    flex: 1;
  }
  .hl {
    font-size: 15px;
    font-weight: 600;
  }
  .sl {
    font-size: 12px;
    color: var(--fg2);
  }
  .pill {
    display: inline-block;
    margin-left: 6px;
    padding: 1px 7px;
    border-radius: 9px;
    background: var(--tc);
    color: var(--xc);
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
    vertical-align: 1px;
  }
  .ex {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
  }
  .narrow .ex {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .x {
    display: block;
    box-sizing: border-box;
    min-width: 0;
    min-height: 44px;
    margin: 0;
    padding: 8px 10px;
    border: 0;
    border-radius: 10px;
    background: var(--tc);
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .x:focus-visible,
  .seg button:focus-visible,
  .ch:focus-visible {
    outline: 2px solid var(--win);
    outline-offset: 1px;
  }
  .lo {
    --tc: var(--t0);
    --xc: var(--x0);
  }
  .hi {
    --tc: var(--t4);
    --xc: var(--x4);
  }
  .x i,
  .x u {
    display: block;
    overflow: hidden;
    font-style: normal;
    text-decoration: none;
    font-size: 11px;
    color: var(--fg2);
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .x b {
    font-size: 18px;
    font-weight: 600;
    color: var(--xc);
  }
  .x span {
    margin-left: 6px;
    font-size: 12px;
    white-space: nowrap;
  }
  .wait {
    grid-column: span 2;
    display: flex;
    align-items: center;
    padding: 8px 10px;
    border: 1px dashed var(--bd);
    border-radius: 10px;
    font-size: 12px;
    color: var(--fg2);
  }
  .sur {
    font-size: 12px;
    color: var(--fg2);
  }
  .sur b {
    color: var(--inj);
    font-weight: 600;
  }
  .ct {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 14px;
    font-weight: 600;
  }
  .cw {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    gap: 4px;
  }
  .ch {
    position: relative;
    flex: 1 1 150px;
    min-height: 56px;
  }
  .auto .ch {
    flex: none;
    height: 150px;
  }
  .ch svg {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
  }
  .b0 {
    fill: var(--l0);
  }
  .b1 {
    fill: var(--l1);
  }
  .b2 {
    fill: var(--l2);
  }
  .b3 {
    fill: var(--l3);
  }
  .b4 {
    fill: var(--l4);
  }
  .past {
    fill: var(--bg);
    opacity: 0.55;
  }
  .inj,
  .sep {
    fill: none;
    stroke: var(--inj);
    stroke-width: 1.5px;
    stroke-dasharray: 4 3;
    vector-effect: non-scaling-stroke;
  }
  .sep {
    stroke: var(--fg2);
    stroke-width: 1px;
    stroke-dasharray: 2 3;
    opacity: 0.6;
  }
  .an {
    fill: var(--fg);
  }
  .p0 {
    fill: var(--l0);
    opacity: 0.5;
  }
  .p1 {
    fill: var(--l2);
    opacity: 0.8;
  }
  .p2 {
    fill: var(--l4);
  }
  .sun {
    fill: var(--sun);
    opacity: 0.13;
  }
  .win {
    fill: var(--win);
    opacity: 0.16;
  }
  .sel {
    fill: var(--fg);
    opacity: 0.22;
  }
  .now {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .now::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: -1px;
    width: 2px;
    border-radius: 1px;
    background: var(--fg);
  }
  .ax {
    display: flex;
    font-size: 11px;
    color: var(--fg2);
  }
  .ax span {
    flex: 1;
    white-space: nowrap;
  }
  .lg {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    font-size: 11px;
    color: var(--fg2);
  }
  .lg span::before {
    content: '';
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: 5px;
    border-radius: 50%;
    background: var(--c);
  }
  .lg .li::before {
    width: 12px;
    height: 0;
    border-top: 2px dashed var(--inj);
    border-radius: 0;
    background: none;
    vertical-align: middle;
  }
  .lg .ls::before {
    background: var(--sun);
  }
  .in {
    animation: in 0.4s ease-out both;
  }
  @keyframes in {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
  }
  .lite .in {
    animation: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .in {
      animation: none;
    }
  }
  /* Styles: CSS only. */
  .minimal {
    --t0: transparent;
    --t1: transparent;
    --t2: transparent;
    --t3: transparent;
    --t4: transparent;
  }
  .minimal .x,
  .minimal .bub {
    border: 1px solid var(--bd);
  }
  .blueprint {
    font-family: ui-monospace, Menlo, Consolas, monospace;
  }
  .blueprint .x,
  .blueprint .bub {
    border: 1px dashed var(--xc, var(--bd));
    border-radius: 4px;
    background: none;
  }
  .blueprint .ch {
    border-bottom: 1px solid var(--bd);
    border-left: 1px solid var(--bd);
  }
`;
