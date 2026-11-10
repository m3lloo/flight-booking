import { useEffect, useRef } from "react";

/**
 * The air: one fixed WebGL field behind the page. Domain-warped noise drifts
 * upward in pale veils; the pointer parts it. Colours are read from the CSS
 * tokens, so the theme stays in one place. Reduced motion renders one still frame.
 */
const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAG = `
precision mediump float;
uniform vec2 res; uniform float t; uniform vec2 mouse;
uniform vec3 c0; uniform vec3 c1; uniform vec3 c2;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for(int i=0;i<4;i++){ v += a*n(p); p = p*2.02 + 7.3; a *= 0.5; } return v; }
void main(){
  vec2 uv = gl_FragCoord.xy / res; vec2 q = uv * vec2(res.x/res.y, 1.0);
  vec2 m = mouse * vec2(res.x/res.y, 1.0);
  float part = smoothstep(0.38, 0.0, distance(q, m));
  vec2 w = q * 1.6 + vec2(0.0, -t * 0.03);
  w += 0.9 * vec2(fbm(w + t*0.02), fbm(w + 4.1 - t*0.02));
  w += (q - m) * part * 0.9;
  float f = fbm(w);
  vec3 col = mix(c0, c1, smoothstep(0.30, 0.72, f));
  col = mix(col, c2, smoothstep(0.55, 0.95, f) * 0.55);
  gl_FragColor = vec4(col, 1.0);
}`;

function token(name: string): [number, number, number] {
  // Canvas 2D resolves any CSS colour (oklch included) to sRGB for us.
  const cx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!cx) return [0.93, 0.9, 0.86];
  cx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  cx.fillRect(0, 0, 1, 1);
  const d = cx.getImageData(0, 0, 1, 1).data;
  return [d[0] / 255, d[1] / 255, d[2] / 255];
}

export function Air() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!canvas || !gl) return;

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const u = (n: string) => gl.getUniformLocation(prog, n);
    gl.uniform3fv(u("c0"), token("--color-paper"));
    gl.uniform3fv(u("c1"), token("--color-paper-2"));
    gl.uniform3fv(u("c2"), token("--stain-3"));

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const pointer = { x: 0.5, y: 0.6, tx: 0.5, ty: 0.6 };
    let raf = 0;
    let visible = true;
    const start = performance.now();

    const resize = () => {
      const w = Math.max(2, Math.floor(window.innerWidth / 2));
      const h = Math.max(2, Math.floor(window.innerHeight / 2));
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
      gl.uniform2f(u("res"), w, h);
    };
    const draw = () => {
      pointer.x += (pointer.tx - pointer.x) * 0.06;
      pointer.y += (pointer.ty - pointer.y) * 0.06;
      gl.uniform1f(u("t"), reduce.matches ? 12 : (performance.now() - start) / 1000);
      gl.uniform2f(u("mouse"), pointer.x, pointer.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = () => {
      draw();
      if (visible && !reduce.matches) raf = requestAnimationFrame(loop);
    };
    const onMove = (e: PointerEvent) => {
      pointer.tx = e.clientX / window.innerWidth;
      pointer.ty = 1 - e.clientY / window.innerHeight;
    };
    const onVisibility = () => {
      visible = !document.hidden;
      cancelAnimationFrame(raf);
      if (visible) loop();
    };

    resize();
    loop();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    reduce.addEventListener("change", onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onVisibility);
      reduce.removeEventListener("change", onVisibility);
    };
  }, []);

  return <canvas ref={ref} className="air" aria-hidden="true" />;
}
