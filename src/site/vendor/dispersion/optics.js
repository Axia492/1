// Dispersion by Ohad Aviv, upstream d32f74188ebc3830d8cf0ee339d351664a2d6799.
// https://github.com/oavivo/dispersion/blob/d32f74188ebc3830d8cf0ee339d351664a2d6799/index.html
// Three.js supplies the GLSL version directive. The shader bodies are unchanged.

export const vertexShader = `void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }`
export const fragmentShader = `precision highp float;
uniform vec2 uRes; uniform float uTime;
uniform sampler2D uTexA; uniform sampler2D uTexB; uniform float uMix;
uniform vec3 uObj; uniform float uS; uniform vec4 uW; uniform float uC;
uniform vec3 uSat; uniform float uSatR;
uniform float uA; uniform float uB; uniform float uN; uniform float uDn;
uniform vec3 uAbs; uniform float uSpin; uniform float uTilt;
uniform float uDark; uniform float uCaustic;
uniform float uStage; uniform float uFloorY;
out vec4 fragColor;
#define CAMZ 4.0
#define K 0.31530734
#define PLANE -1.0
#define TAU 6.28318531

mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,s,-s,c); }
float smin(float a,float b,float k){ float h=clamp(0.5+0.5*(b-a)/k,0.,1.); return mix(b,a,h)-k*h*(1.-h); }
float smax(float a,float b,float k){ return -smin(-a,-b,k); }

float sdBlob(vec3 p){
  p.y *= 1.05;
  float d = length(p) - 0.64;
  d += 0.032*sin(p.x*4.6+uTime*0.9)*sin(p.y*4.1+uTime*1.13)*sin(p.z*4.9+uTime*0.71);
  return d;
}
float sdLens(vec3 p){
  float R=1.32, c=1.06;
  return smax(length(p-vec3(0.,0.,-c))-R, length(p+vec3(0.,0.,-c))-R, 0.05);
}
float sdPrism(vec3 p){
  vec3 q = vec3(p.x, p.z, p.y);
  vec3 a = abs(q);
  return max(a.z-0.62, max(a.x*0.866025+q.y*0.5, -q.y)-0.47) - 0.03;
}
float sdGem(vec3 p){
  p.y += 0.08;
  float r = length(p.xz);
  float ang = atan(p.z, p.x);
  float sec = TAU/8.;
  float a1 = mod(ang+sec*0.5, sec)-sec*0.5;
  float a2 = mod(ang, sec)-sec*0.5;
  vec2 q1 = vec2(r*cos(a1), p.y);
  vec2 q2 = vec2(r*cos(a2), p.y);
  float girdle = r - 0.74;
  float table = p.y - 0.24;
  float crown = dot(q1 - vec2(0.74, 0.03), normalize(vec2(0.66, 1.0)));
  float pav   = dot(q2 - vec2(0.74,-0.03), normalize(vec2(0.88,-1.0)));
  return max(max(girdle, table), max(crown, pav));
}
// nine-sided cut pyramid; the micro-facets live in the normals (facetN)
float sdCrystal(vec3 p){
  float r = length(p.xz);
  float ang = atan(p.z, p.x);
  float sec = TAU/9.;
  float a = mod(ang+sec*0.5, sec)-sec*0.5;
  vec2 q = vec2(r*cos(a), p.y);
  float side = dot(q - vec2(0., 0.86), normalize(vec2(1.45, 0.78)));
  return max(side, -p.y - 0.6);
}
float shapeSD(vec3 q){
  float d = 0.;
  if(uW.x>0.001) d += uW.x*sdBlob(q);
  if(uW.y>0.001) d += uW.y*sdLens(q);
  if(uW.z>0.001) d += uW.z*sdPrism(q);
  if(uW.w>0.001) d += uW.w*sdGem(q);
  if(uC>0.001)   d += uC*sdCrystal(q);
  return d;
}
vec3 toLocal(vec3 p){
  vec3 q = (p-uObj)/uS;
  q.yz = rot(uTilt)*q.yz;
  q.xz = rot(uSpin)*q.xz;
  return q;
}
float map(vec3 p){
  float d = shapeSD(toLocal(p))*uS;
  float s = length(p-uSat)-uSatR;
  return smin(d, s, 0.24*uS);
}
vec3 calcN(vec3 p){
  vec2 e = vec2(1.,-1.)*0.0012;
  return normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx));
}
vec3 hash3(vec3 p){
  p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6)));
  return fract(sin(p)*43758.5453);
}
// 3D Voronoi cell -> one random tilt per cell = flat micro-facets
vec3 facetJitter(vec3 q){
  vec3 g = floor(q), f = fract(q); float best = 1e9; vec3 id = g;
  for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec3 o = vec3(float(x),float(y),float(z));
    vec3 r = o + hash3(g+o) - f; float d = dot(r,r);
    if(d<best){ best=d; id=g+o; }
  }
  return hash3(id*1.37+11.)*2.-1.;
}
vec3 facetN(vec3 p, vec3 n){
  if(uC<0.01) return n;
  return normalize(n + uC*0.5*facetJitter(toLocal(p)*8.0));
}
vec2 proj(vec3 P){ vec2 s = P.xy/((CAMZ-P.z)*K); return vec2(s.x*uRes.y/uRes.x, s.y)*0.5+0.5; }
vec3 bgTex(vec2 uv){ return mix(texture(uTexA,uv).rgb, texture(uTexB,uv).rgb, uMix); }
vec3 envStudio(vec3 d){
  vec3 c = mix(vec3(0.05,0.055,0.07), vec3(0.83,0.85,0.89), smoothstep(-0.5,0.7,d.y));
  c *= mix(1.0, 0.42, uDark);
  float s1 = smoothstep(0.16,0.02,abs(d.x+0.5))*smoothstep(0.0,0.45,d.y);
  float s2 = smoothstep(0.07,0.0,abs(d.y-0.42))*smoothstep(-0.1,0.5,d.x);
  float s3 = smoothstep(0.25,0.0,length(d.xy-vec2(0.55,0.62)));
  return c + vec3(1.0,0.99,0.97)*(s1*1.3+s2*0.9+s3*0.6);
}
// dark stage: a ring of vertical spotlights, an overhead key and a frontal fill
vec3 envStage(vec3 d){
  float a = atan(d.x, -d.z);
  float beams = pow(max(0., cos(a*5.0)), 50.) * smoothstep(-0.05, 0.5, d.y);
  float top = smoothstep(0.5, 0.95, d.y);
  float front = pow(max(0., dot(d, normalize(vec3(0.25,0.35,1.0)))), 24.);
  float key = pow(max(0., dot(d, normalize(vec3(-0.2,1.0,0.35)))), 6.);
  return vec3(0.012,0.013,0.017) + vec3(0.93,0.96,1.0)*(beams*5.0 + top*4.0 + front*2.6 + key*1.6);
}
vec3 env(vec3 d){
  vec3 c = envStudio(d);
  if(uStage>0.001) c = mix(c, envStage(d), uStage);
  return c;
}
vec3 bgAlong(vec3 P, vec3 d){
  if(d.z > -0.05) return env(d);
  float t = (PLANE-P.z)/d.z;
  return bgTex(proj(P+d*t));
}
float bump(float t,float c,float w){ float x=(t-c)/w; return max(0.,1.-x*x); }
vec3 spec(float t){ return vec3(bump(t,0.83,0.3)+0.3*bump(t,0.0,0.14), bump(t,0.52,0.28), bump(t,0.17,0.25)); }
float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
bool sphHit(vec3 ro, vec3 rd, vec3 c, float r, out vec2 h2){
  vec3 oc = ro-c; float b = dot(oc,rd); float h = b*b-(dot(oc,oc)-r*r);
  if(h<0.) return false; h = sqrt(h); h2 = vec2(-b-h,-b+h); return h2.y>0.;
}

// full glass shading for a surface point P hit along rd
vec3 shadeGlass(vec3 P, vec3 rd){
  vec3 L = normalize(vec3(-0.32,0.48,0.82));
  vec3 N0 = calcN(P);
  vec3 N = facetN(P, N0);
  if(dot(rd,N) > -0.05) N = N0;
  float cosi = clamp(dot(-rd,N),0.,1.);
  float F0 = pow((uN-1.)/(uN+1.),2.);
  float F = F0+(1.-F0)*pow(1.-cosi,5.);
  vec3 d = refract(rd,N,1./uN);
  vec3 q = P - N0*0.003;
  float len = 0.;
  vec3 eN = N0;
  for(int b=0;b<3;b++){
    float s = 0.004;
    for(int i=0;i<56;i++){
      float h = -map(q+d*s);
      if(h<0.0006) break;
      s += max(h*0.9,0.003);
      if(s>3.) break;
    }
    q += d*s; len += s;
    vec3 e0 = calcN(q);
    eN = facetN(q, e0);
    if(dot(d,eN) < 0.05) eN = e0;
    vec3 r = refract(d,-eN,uN);
    if(dot(r,r)>0.0001 || b==2) break;
    d = reflect(d,eN);
    q -= e0*0.003;
  }
  vec3 acc = vec3(0.), ws = vec3(0.);
  for(int i=0;i<7;i++){
    float k = float(i)/6.;
    float lam = mix(0.40,0.70,k);
    float n = uA+uB/(lam*lam);
    vec3 w = spec(k);
    vec3 r = refract(d,-eN,n);
    vec3 c = dot(r,r)<0.0001 ? env(reflect(d,eN))*0.85 : bgAlong(q+eN*0.003,r);
    acc += c*w; ws += w;
  }
  vec3 trans = acc/ws * exp(-uAbs*len/max(uS,0.05));
  trans *= 1. + uStage*1.7;
  vec3 R = reflect(rd,N);
  vec3 col = mix(trans, env(R), F);
  col += pow(max(dot(R,L),0.),90.)*1.6 + pow(max(dot(R,normalize(vec3(0.6,0.55,0.6))),0.),40.)*0.35;
  return col;
}

void main(){
  vec2 frag = gl_FragCoord.xy;
  vec2 p = (frag-0.5*uRes)/(0.5*uRes.y);
  vec3 ro = vec3(0.,0.,CAMZ);
  vec3 rd = normalize(vec3(p*K,-1.));
  vec3 L = normalize(vec3(-0.32,0.48,0.82));
  vec3 col;

  float t0 = 1e9, t1 = -1.; vec2 bh;
  if(sphHit(ro,rd,uObj,1.25*uS,bh)){ t0=min(t0,max(bh.x,0.)); t1=max(t1,bh.y); }
  if(sphHit(ro,rd,uSat,uSatR+0.3*uS,bh)){ t0=min(t0,max(bh.x,0.)); t1=max(t1,bh.y); }

  bool hit = false; float t = t0;
  if(t1 > 0. && uS > 0.002){
    for(int i=0;i<96;i++){
      float d = map(ro+rd*t);
      if(d<0.0006){ hit=true; break; }
      t += d*0.9;
      if(t>t1) break;
    }
  }

  if(hit){
    col = shadeGlass(ro+rd*t, rd);
  } else {
    float tp = (PLANE-ro.z)/rd.z;
    vec3 P = ro+rd*tp;
    col = bgTex(frag/uRes);
    // contact shadow + caustic on the back wall (studio sections only)
    vec3 v1 = uObj-P; float c1 = dot(v1,L); float dd1 = length(v1-L*c1);
    vec3 v2 = uSat-P; float c2 = dot(v2,L); float dd2 = length(v2-L*c2);
    if(uStage < 0.999 && uS > 0.002 && (dd1<1.35*uS || dd2<uSatR+0.35*uS)){
      float m = 1e3, sh = 1., s = 0.05;
      for(int i=0;i<48;i++){
        float h = map(P+L*s);
        m = min(m,h);
        if(h>0.) sh = min(sh, 10.*h/s);
        s += clamp(abs(h)*0.85,0.008,0.25);
        if(s>6.) break;
      }
      float inside = smoothstep(0.0,-0.04*uS,m);
      float occl = (1.-clamp(sh,0.,1.))*(1.-inside);
      float ring = exp(-abs(m)/(0.035*uS));
      vec3 cs = col;
      cs *= 1. - 0.16*occl - 0.30*ring;
      cs *= mix(1., 0.86, inside);
      float base = -m/uS;
      float fr = 1.+uDn*1.6;
      vec3 foc = vec3(smoothstep(0.10,0.5,base), smoothstep(0.10,0.5,base*fr), smoothstep(0.10,0.5,base*fr*fr));
      foc = foc*foc*foc;
      cs += foc*uCaustic*(0.55+(uN-1.)*0.45);
      col = mix(cs, col, uStage);
    }
    // polished stage floor with a traced mirror reflection
    if(uStage > 0.001 && rd.y < -0.0001){
      float tf = (uFloorY-ro.y)/rd.y;
      if(tf > 0. && tf < tp){
        vec3 Pf = ro+rd*tf;
        vec3 rr = reflect(rd, vec3(0.,1.,0.));
        vec3 refl = vec3(0.);
        bool rh = false; float rt = 0.;
        if(sphHit(Pf,rr,uObj,1.25*uS,bh)){
          rt = max(bh.x,0.);
          for(int i=0;i<64;i++){
            float d = map(Pf+rr*rt);
            if(d<0.001){ rh=true; break; }
            rt += d*0.9;
            if(rt>bh.y) break;
          }
        }
        if(rh) refl = shadeGlass(Pf+rr*rt, rr);
        else if(rr.z < -0.01){ float tb = (PLANE-Pf.z)/rr.z; refl = bgTex(proj(Pf+rr*tb))*0.22; }
        float dist = length(Pf.xz-uObj.xz)/uS;
        float fade = mix(0.4, 0.2, smoothstep(0.,3.,dist));
        vec3 fc = vec3(0.006,0.007,0.009) + refl*fade + vec3(0.72,0.8,0.95)*exp(-dist*2.2)*0.2;
        float blend = smoothstep(0.0, 0.9, Pf.z - PLANE);
        col = mix(col, mix(col, fc, blend), uStage);
      }
    }
  }
  // bloom-like halo around the lit crystal
  if(uStage > 0.001 && uS > 0.002){
    vec3 v = uObj-ro; float tc = dot(v,rd); float dr = length(v-rd*tc)/uS;
    col += uStage*vec3(0.82,0.88,1.0)*(0.3*exp(-max(dr-0.2,0.)*2.0) + 0.12*exp(-dr*0.8));
  }
  col += (hash(frag+fract(uTime*0.37)*91.7)-0.5)*0.022;
  fragColor = vec4(clamp(col,0.,1.),1.);
}`
