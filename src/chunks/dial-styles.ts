export const css = `
  .dt {
    fill: var(--fg2);
    font-size: 9.5px;
    text-anchor: middle;
  }
  .r0,
  .r1,
  .dsun,
  .dwin,
  .dsel {
    fill: none;
    stroke-width: 18px;
  }
  .r1 {
    stroke-width: 14px;
  }
  .s0 {
    stroke: var(--l0);
  }
  .s1 {
    stroke: var(--l1);
  }
  .s2 {
    stroke: var(--l2);
  }
  .s3 {
    stroke: var(--l3);
  }
  .s4 {
    stroke: var(--l4);
  }
  .ghost {
    stroke: var(--fg2);
    opacity: 0.15;
  }
  .dsun {
    stroke: var(--sun);
    stroke-width: 2.5px;
  }
  .dwin {
    stroke: var(--win);
    stroke-width: 2.5px;
  }
  .dsel {
    stroke: var(--fg);
    stroke-width: 22px;
    opacity: 0.35;
  }
  .dlo,
  .dhi {
    fill: var(--l0);
    stroke: var(--fg);
    stroke-width: 1.5px;
  }
  .dhi {
    fill: var(--l4);
  }
  .nd {
    stroke: var(--fg);
    stroke-width: 2px;
    stroke-linecap: round;
    transform-origin: 110px 110px;
  }
  .dp,
  .dl,
  .dh {
    fill: var(--fg);
    font-size: 22px;
    font-weight: 600;
    text-anchor: middle;
  }
  .mini .dp {
    font-size: 30px;
  }
  .dl,
  .dh {
    fill: var(--fg2);
    font-size: 10px;
    font-weight: 400;
  }
  .dk {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 3px;
    font-size: 11px;
    color: var(--fg2);
  }
  .dk span::before {
    content: '';
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: 5px;
    border-radius: 50%;
    background: var(--c, var(--fg2));
  }
  .dk .k0::before {
    width: 5px;
    height: 5px;
    margin: 0 6px 1px 1px;
  }
`;
