/**
 * Boot-time brand animation. The same markup and `.bf-boot*` classes are
 * inlined in `index.html` so the first paint matches this React fallback and
 * there is no flash while the app boots.
 */
export function BootSplash() {
  return (
    <div
      className="bf-boot"
      data-boot-splash="true"
      role="status"
      aria-label="Loading BornFluent"
    >
      <div className="bf-boot-stage" aria-hidden="true">
        <div className="bf-boot-mark-wrap">
          <span className="bf-boot-halo" />
          <span className="bf-boot-mark">
            <span className="bf-boot-mark-float">
              <img src="/images/logo-mark.svg" alt="" width={72} height={72} />
              <span className="bf-boot-shine" />
            </span>
          </span>
        </div>
        <div className="bf-boot-word">
          <span>Born</span>
          <span className="bf-boot-accent">Fluent</span>
        </div>
        <div className="bf-boot-tagline">GRADED READER</div>
        <div className="bf-boot-dots">
          <span />
          <span />
          <span />
        </div>
      </div>
    </div>
  );
}
