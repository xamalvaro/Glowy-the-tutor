/** An on/off switch for the top bar. */
export function TopbarSwitch({
  name,
  on,
  onChange,
}: {
  name: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={name}
      title={`Turn ${name.toLowerCase()} ${on ? "off" : "on"}`}
      className="topswitch"
      onClick={() => onChange(!on)}
    >
      <span aria-hidden="true">{name}</span>
      <i aria-hidden="true">{on ? "On" : "Off"}</i>
    </button>
  );
}
