/**
 * Curtains in front of the LED wall's card. Closed until the first card, then they open once and
 * stay out of the way, so nothing ever moves behind words she is reading.
 */
export function Curtain({ open }: { open: boolean }) {
  return (
    <div className={open ? "curtain open" : "curtain"}>
      <i className="drape drape-left" aria-hidden="true" />
      <i className="drape drape-right" aria-hidden="true" />
      <i className="valance" aria-hidden="true" />
      {!open && <p className="curtain-sign">Tonight&apos;s show is about to start</p>}
    </div>
  );
}
