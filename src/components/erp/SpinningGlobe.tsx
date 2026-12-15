import { useEffect, useRef, useState } from "react";
import fallback from "@/assets/nexus-earth-clean.png.asset.json";
import texture from "@/assets/earth-texture.jpg.asset.json";

/** Decorative 3D Earth rotating on its axis; static artwork shown before load, without WebGL, or with reduced motion. */
export function SpinningGlobe() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let disposed = false;
    let cleanup = () => {};

    void import("three").then((THREE) => {
      if (disposed) return;
      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      } catch {
        return;
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setClearColor(0x000000, 0);
      mount.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
      camera.position.z = 4.9;

      const earthTexture = new THREE.TextureLoader().load(texture.url, () => !disposed && setReady(true));
      earthTexture.colorSpace = THREE.SRGBColorSpace;
      earthTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();

      const geometry = new THREE.SphereGeometry(1, 96, 96);
      // Glass globe in the brand style: gold continents over a translucent teal sphere.
      const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { map: { value: earthTexture } },
        vertexShader:
          "varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying vec3 vN;
          void main(){
            vec3 c = texture2D(map, vUv).rgb;
            float land = smoothstep(-0.02, 0.004, c.r - c.b);
            float rim = pow(1.0 - max(dot(vN, vec3(0.0,0.0,1.0)), 0.0), 2.2);
            float light = 0.65 + 0.35 * max(dot(vN, normalize(vec3(-0.5,0.4,0.8))), 0.0);
            vec3 ocean = mix(vec3(0.86,0.96,0.97), vec3(0.16,0.7,0.72), rim);
            vec3 gold = mix(vec3(0.72,0.48,0.14), vec3(1.0,0.82,0.42), light);
            vec3 col = mix(ocean, gold * light, land);
            float alpha = mix(0.18 + rim * 0.55, 0.96, land);
            gl_FragColor = vec4(col, alpha);
          }`,
      });
      const earth = new THREE.Mesh(geometry, material);
      earth.rotation.z = 0.41; // axial tilt
      const pivot = new THREE.Group();
      pivot.add(earth);
      scene.add(pivot);

      const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xe8b85a, transparent: true, opacity: 0.85 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.008, 8, 160), ringMaterial);
      ring.rotation.set(1.25, 0.25, 0.2);
      scene.add(ring);
      const ring2Material = new THREE.MeshBasicMaterial({ color: 0x35e0d6, transparent: true, opacity: 0.6 });
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.006, 8, 160), ring2Material);
      ring2.rotation.set(1.4, -0.3, -0.15);
      scene.add(ring2);

      const glowMaterial = new THREE.ShaderMaterial({
        transparent: true,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        uniforms: { glowColor: { value: new THREE.Color(0x35e0d6) } },
        vertexShader: "varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader: "uniform vec3 glowColor; varying vec3 vN; void main(){ float i = pow(0.62 - dot(vN, vec3(0.0,0.0,1.0)), 3.0); gl_FragColor = vec4(glowColor, 1.0) * i; }",
      });
      const glow = new THREE.Mesh(new THREE.SphereGeometry(1.1, 64, 64), glowMaterial);
      glow.renderOrder = -1;
      scene.add(glow);

      scene.add(new THREE.AmbientLight(0xd8f4f4, 1.6));
      const sun = new THREE.DirectionalLight(0xffffff, 2.6);
      sun.position.set(-3, 1.5, 4);
      scene.add(sun);

      const resize = () => {
        const size = mount.clientWidth || 1;
        renderer.setSize(size, size, false);
        camera.aspect = 1;
        camera.updateProjectionMatrix();
      };
      resize();
      const observer = new ResizeObserver(resize);
      observer.observe(mount);

      let frame = 0;
      let last = performance.now();
      const tick = (now: number) => {
        const delta = Math.min(now - last, 100) / 1000;
        last = now;
        earth.rotation.y += delta * 0.18;
        renderer.render(scene, camera);
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);

      cleanup = () => {
        cancelAnimationFrame(frame);
        observer.disconnect();
        geometry.dispose();
        material.dispose();
        earthTexture.dispose();
        glow.geometry.dispose();
        ring.geometry.dispose();
        ring2.geometry.dispose();
        ringMaterial.dispose();
        ring2Material.dispose();
        glowMaterial.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    });

    return () => {
      disposed = true;
      cleanup();
    };
  }, []);

  return (
    <div className="nexus-globe-3d" data-ready={ready ? "true" : "false"} data-testid="spinning-globe" aria-hidden="true">
      <img src={fallback.url} alt="" className="auth-globe nexus-globe nexus-globe-fallback" fetchPriority="high" />
      <div ref={mountRef} className="nexus-globe-canvas" />
      <span className="nexus-globe-ripple" />
    </div>
  );
}
