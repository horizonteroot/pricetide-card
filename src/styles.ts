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
    --pg: #4b5468;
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
    --pg: #c5cad3;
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
  /* Four in a row from 560 px of card width (526 px here), 2 x 2 below. */
  .ex {
    display: grid;
    grid-template-columns: repeat(
      auto-fit,
      minmax(max(25% - 7px, min(50% - 5px, (526px - 100%) * 999)), 1fr)
    );
    gap: 8px;
  }
  /* The time goes under the price when both do not fit on one line. */
  .x {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    align-content: flex-start;
    column-gap: 6px;
    box-sizing: border-box;
    min-width: 0;
    min-height: 44px;
    margin: 0;
    padding: 8px 10px;
    overflow: hidden;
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
    flex: none;
    width: 100%;
    font-style: normal;
    text-decoration: none;
    color: var(--fg2);
  }
  .x i,
  .x b,
  .x span {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .x i,
  .x u,
  .x span {
    font-size: 11px;
  }
  .x b {
    font-size: 18px;
    font-weight: 600;
    color: var(--xc);
  }
  .x.wt {
    border: 1px dashed var(--fg2);
    background: none;
    color: var(--fg2);
  }
  .wt b {
    color: var(--fg2);
  }
  .tm {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 12%;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0 8px;
    font-size: 12px;
    color: var(--fg2);
    text-align: center;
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
    touch-action: pan-y;
  }
  .ch > * {
    pointer-events: none;
  }
  .toast {
    padding: 8px 12px;
    border-radius: 10px;
    background: var(--t0);
    color: var(--x0);
    font-size: 13px;
    font-weight: 600;
  }
  .hm {
    content-visibility: auto;
  }
  .hr {
    display: flex;
    gap: 8px;
    margin-top: 8px;
  }
  .hd7 {
    display: flex;
    flex-direction: column;
    width: 56px;
    height: 141px;
    font-size: 10px;
    color: var(--fg2);
  }
  .hd7 span {
    flex: 1;
    overflow: hidden;
    white-space: nowrap;
  }
  .hd7 span:last-child {
    flex: 2.4;
    padding-top: 6px;
  }
  .hr svg {
    flex: 1;
    width: 0;
    height: 141px;
  }
  .hx {
    padding-left: 64px;
  }
  .hv {
    fill: var(--fg2);
    opacity: 0.6;
  }
  .auto .cw,
  .auto .col {
    flex: none;
  }
  .auto .ch {
    flex: none;
    height: 150px;
  }
  .auto.wide .ch {
    height: 220px;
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
  .pg {
    --l0: var(--pg);
    --l1: var(--pg);
    --l2: var(--pg);
    --l3: var(--pg);
    --l4: var(--pg);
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
    position: relative;
    display: flex;
    font-size: 11px;
    color: var(--fg2);
  }
  .ax span {
    flex: 1;
    white-space: nowrap;
  }
  /* Chart axis: the card hides the labels that do not fit (see _onAxis). */
  #ax {
    flex: none;
    height: 1.3em;
  }
  #ax span {
    position: absolute;
  }
  [data-h] .h1,
  [data-h] .h3,
  [data-h='2'] .h2 {
    visibility: hidden;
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

  /* Layouts */
  .dot {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--c, var(--fg2));
  }
  .chip {
    flex-direction: row;
    align-items: center;
    gap: 8px;
    padding: 2px 12px;
    border-radius: 20px;
    font-size: 13px;
    white-space: nowrap;
  }
  .chip .sl {
    font-size: 11px;
  }
  .small {
    justify-content: space-between;
    gap: 2px;
    padding: 12px;
  }
  .sh {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--fg2);
    white-space: nowrap;
  }
  .sh .pill {
    margin-left: auto;
  }
  .sv b {
    font-size: 26px;
    font-weight: 600;
    color: var(--xc, var(--fg));
  }
  .sv span {
    margin-left: 4px;
    font-size: 11px;
    color: var(--fg2);
  }
  .small .sl,
  .medium_plus .hl,
  .medium_plus .sl {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .medium {
    flex-direction: row;
    gap: 8px;
    padding: 12px;
  }
  .medium .bub {
    display: flex;
    flex-direction: column;
    justify-content: center;
    width: 84px;
    min-width: 84px;
    padding: 4px;
  }
  .medium .bub b {
    font-size: 22px;
  }
  .medium .ex {
    flex: 1;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }
  .medium .x,
  .medium_plus .x {
    min-height: 0;
    padding: 4px 6px;
  }
  /* Two lines per cell is all the height there is: one line for price and time. */
  .medium .x {
    display: block;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .medium .x i {
    display: block;
  }
  .medium .x b {
    font-size: 15px;
  }
  .medium .x span {
    margin-left: 5px;
  }
  .medium_plus {
    gap: 8px;
    padding: 12px;
  }
  .medium_plus .hd {
    gap: 8px;
  }
  .medium_plus .bub {
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-width: 0;
    height: 46px;
    padding: 2px 10px;
    border-radius: 10px;
  }
  .medium_plus .bub b {
    font-size: 18px;
  }
  .medium_plus .bub span {
    font-size: 10px;
  }
  .medium_plus .hl {
    font-size: 13px;
  }
  .medium_plus .ex {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 4px;
  }
  .medium_plus .x {
    padding: 4px 5px;
    column-gap: 3px;
  }
  .medium_plus .x b {
    font-size: 13px;
  }
  .medium_plus .ch {
    flex: 1 1 0;
    min-height: 30px;
  }
  .medium_plus .tm {
    font-size: 11px;
  }
  .large .ex {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .low .x {
    min-height: 0;
    padding: 4px 10px;
  }
  button.hd {
    width: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .main,
  .col {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    gap: 12px;
    min-width: 0;
    min-height: 0;
  }
  .wide .main {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    gap: 20px;
  }
  /* View selector */
  .defs {
    position: absolute;
    width: 0;
    height: 0;
  }
  .seg {
    display: flex;
    flex: none;
    overflow: hidden;
    border: 1px solid var(--bd);
    border-radius: 8px;
  }
  .seg button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-width: 36px;
    height: 32px;
    margin: 0;
    padding: 0 9px;
    border: 0;
    background: none;
    color: var(--fg2);
    font: inherit;
    font-size: 12px;
    font-weight: 400;
    cursor: pointer;
  }
  .seg button[aria-pressed='true'] {
    background: rgba(160, 168, 181, 0.2);
    color: var(--fg);
  }
  .seg svg {
    width: 16px;
    height: 16px;
    fill: currentColor;
  }
  .narrow .seg button {
    min-width: 44px;
    height: 44px;
  }
  .fade {
    animation: fade 0.15s linear both;
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
  /* Dial: only the boxes. What is drawn inside comes with its chunk. */
  .auto .dw .ch {
    height: 260px;
  }
  /* The dial of the large layout grows under the title row: its corners are empty. */
  .large .dw {
    margin-top: -46px;
  }
  .large .ct {
    position: relative;
    z-index: 1;
  }
  .medium_plus .dw {
    flex-direction: row;
    gap: 12px;
  }
  .medium_plus .dw .ch {
    flex: none;
    width: 104px;
  }
  .qw div {
    display: flex;
    gap: 8px;
    font-size: 12px;
    color: var(--fg2);
  }
  .qw span:first-child {
    flex: 1;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .qw b {
    color: var(--win);
    font-weight: 600;
  }
  @media (prefers-reduced-motion: reduce) {
    .fade {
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
