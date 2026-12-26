// GlassTabBar subset of bilalgursen/liquid-glass, engine.ts (2107a389).
// MIT © 2026 Bilal Abdullah Gürşen, public/liquid-glass-LICENSE.txt.
// tabField/tabProfile and tabSeen use the unzoid optics credited in
// glass-tab-bar-motion.ts (MIT, public/dock-lens-LICENSE.txt).
// Only the label layer is needed here. The existing glassy-liquid surface
// still draws the track, rim and shadow. All lens measurements are CSS px.
const VERTEX = `#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }
`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uFront;
uniform vec2 uSize, uCenter, uHalf, uScale;
uniform float uLift, uRise;
uniform vec2 uTabs;
out vec4 o;

float tabProfile(float within, float band) {
  float t = clamp(within / max(band, 1e-4), 0.0, 1.0);
  return 1.0 - sqrt(t * (2.0 - t));
}
vec3 tabField(vec2 p, vec2 h) {
  float r = min(h.x, h.y);
  vec2 v = p - clamp(p, r - h, h - r);
  float l = length(v);
  return vec3(l > 1e-4 ? v / l : vec2(0.0, -1.0), l - r);
}

// The texture packs the normal and the selected labels in two rows.
// Keep the two weights of each icon together as the lens passes over it.
vec4 ink(vec2 samplePx) {
  vec2 uv = clamp(samplePx / uSize, 0.0, 1.0) * vec2(1.0, .5);
  float tab = round((samplePx.x - uTabs.x) / uTabs.y);
  float proximity = abs((uCenter.x - uTabs.x) / uTabs.y - tab);
  // At either end of smoothstep the second sample contributes nothing.
  // This includes the entire release when the lens is over the target.
  vec2 selected = uv + vec2(0.0, .5);
  if (proximity <= .27) return textureLod(uFront, selected, 0.0);
  if (proximity >= .73) return textureLod(uFront, uv, 0.0);
  return mix(textureLod(uFront, selected, 0.0), textureLod(uFront, uv, 0.0),
             smoothstep(.27, .73, proximity));
}
vec4 tabSeen(vec2 p, vec2 h) {
  vec3 f = tabField(p, h);
  if(f.z>=0.0)return ink(uCenter+p*uScale);
  float within = -f.z;
  float size = 2.0 * min(h.x, h.y);
  float material = 0.2 * size * uLift * tabProfile(within, 0.16 * size);
  float content = 17.5 * uLift * tabProfile(within + material, 11.2);
  vec2 label = (p - f.xy * (material + content)) / (1.0 + .16 * uRise);
  return ink(uCenter + label*uScale);
}
// GlassTabBar's seven spectral samples along the inner edge. The original
// composites over a snapshot. Carry alpha here for the live glass below.
vec4 tabLens(vec2 p, vec2 h, float px) {
  vec3 f = tabField(p, h);
  float depth = -f.z;
  vec4 seen = tabSeen(p,h);
  if (depth > 0.0 && depth < 14.0) {
    vec2 way = mat2(-0.258819, 0.965926, 0.965926, 0.258819) * f.xy * (2.0 * min(h.x, h.y) * uLift / 57.0);
    vec4 w1 = tabSeen(p + way, h);
    vec4 c1 = tabSeen(p - way, h);
    vec4 w2 = tabSeen(p + 2.0 * way, h);
    vec4 c2 = tabSeen(p - 2.0 * way, h);
    vec4 w3 = tabSeen(p + 3.0 * way, h);
    vec4 c3 = tabSeen(p - 3.0 * way, h);
    vec2 ra = (w1.ra + 2.0*w2.ra + 3.0*w3.ra)/6.0;
    vec2 ga = (3.0*seen.ga + 2.0*(w1.ga + c1.ga) + w2.ga + c2.ga)/9.0;
    vec2 ba = (c1.ba + 2.0*c2.ba + 3.0*c3.ba)/6.0;
    vec4 parted = vec4(ra.x,ga.x,ba.x,max(ra.y,max(ga.y,ba.y)));
    seen = mix(seen,parted,(1.0-depth/14.0)*smoothstep(0.0,px,depth)*uLift);
  }
  if (depth > 0.0 && depth < .8*px) {
    float cover = 1.0 - smoothstep(-.8*px, .8*px, f.z);
    seen = mix(ink(uCenter+p*uScale), seen, cover);
  }
  return seen;
}
void main() {
  vec2 st = gl_FragCoord.xy / vec2(textureSize(uFront, 0));
  vec2 point = vec2(st.x, 1.0 - 2.0 * st.y) * uSize;
  // Use the CSS rim's local space so its stretched ends match exactly.
  vec2 p = (point - uCenter) / uScale;
  if (abs(p.x) >= uHalf.x || abs(p.y) >= uHalf.y) {
    o = ink(point);
    return;
  }
  o = tabLens(p, uHalf, uSize.x/float(textureSize(uFront, 0).x));
}`;

// Single-program version of the kit's engine. The GPU gets the two rows
// once when the bar's geometry or palette changes. Movement uses uniforms.
export function tabProgram(canvas:HTMLCanvasElement){
  const gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false,depth:false,stencil:false,powerPreference:'low-power'});
  if(!gl)return;
  const program=gl.createProgram();
  if(!program)return;
  for(const [type,src] of [[gl.VERTEX_SHADER,VERTEX],[gl.FRAGMENT_SHADER,FRAGMENT]] as const){
    const shader=gl.createShader(type);
    if(!shader){gl.deleteProgram(program);return;}
    gl.shaderSource(shader,src);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.bindAttribLocation(program,0,'a');
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)){gl.deleteProgram(program);return;}
  gl.useProgram(program);
  const buffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  const texture=gl.createTexture();
  if(!texture || !buffer){
    gl.deleteBuffer(buffer);
    gl.deleteTexture(texture);
    gl.deleteProgram(program);
    return;
  }
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  const uniform=(name:string)=>gl.getUniformLocation(program,name);
  const center=uniform('uCenter'),half=uniform('uHalf'),scale=uniform('uScale'),lift=uniform('uLift'),rise=uniform('uRise');
  return {
    upload(labels:HTMLCanvasElement,width:number,height:number,centers:number[]){
      canvas.width=labels.width;
      canvas.height=labels.height/2;
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.uniform2f(uniform('uSize'),width,height);
      gl.uniform2f(uniform('uTabs'),centers[0],centers[1]-centers[0]);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,labels);
      return gl.getError()===gl.NO_ERROR;
    },
    render(x:number,y:number,w:number,h:number,sx:number,sy:number,amount:number,size:number){
      if(gl.isContextLost())return false;
      gl.uniform2f(center,x,y);
      gl.uniform2f(half,w/2,h/2);
      gl.uniform2f(scale,sx,sy);
      gl.uniform1f(lift,Math.min(1,amount));
      gl.uniform1f(rise,size);
      gl.drawArrays(gl.TRIANGLES,0,3);
      return true;
    },
    destroy(){
      gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    }
  };
}
