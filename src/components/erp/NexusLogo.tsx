import {
  NEXUS_CLOUD_ERP_LOGO_DARK,
  NEXUS_CLOUD_ERP_LOGO_LIGHT,
} from "@/assets/nexus-cloud-erp-logo";

/**
 * Approved logo on a transparent background. Both colour variants of the
 * same symbol are rendered; CSS shows the one that stays legible on the
 * active theme surface (`auth` = sign-in background, `chrome` = header /
 * sidebar, which is navy in the main theme even though the theme is light).
 */
export function NexusLogo({
  className,
  surface,
  alt,
}: {
  className: string;
  surface: "auth" | "chrome";
  alt: string;
}) {
  return (
    <span className={`nexus-logo-surface nexus-logo-${surface}`} role="img" aria-label={alt}>
      <img
        src={NEXUS_CLOUD_ERP_LOGO_LIGHT}
        alt=""
        aria-hidden="true"
        className={`${className} nexus-logo-light`}
      />
      <img
        src={NEXUS_CLOUD_ERP_LOGO_DARK}
        alt=""
        aria-hidden="true"
        className={`${className} nexus-logo-dark`}
      />
    </span>
  );
}
