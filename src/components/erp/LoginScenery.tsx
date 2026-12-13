import skyline from "@/assets/nexus-skyline-clean.webp.asset.json";
import office from "@/assets/nexus-office-clean.webp.asset.json";

export function LoginScenery() {
  return (
    <div className="nexus-scenery" aria-hidden="true">
      <img className="nexus-skyline" src={skyline.url} alt="" />
      <img className="nexus-office" src={office.url} alt="" />
      <div className="nexus-floor-light nexus-floor-cyan" />
      <div className="nexus-floor-light nexus-floor-gold" />
    </div>
  );
}
