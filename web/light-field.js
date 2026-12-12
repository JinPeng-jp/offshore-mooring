import * as T from 'three';

// One periodic noise field for clouds, wind ripples and the moving underwater
// light field. Pre-filtered mip levels keep distant waves from aliasing.
function surfaceField() {
  const n=512, mask=n-1, heights=new Float32Array(n*n);
  const pixels=new Uint8Array(n*n*4);
  let seed=234939;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const lattice=Float32Array.from({length:n*n},random);
  const fade=t=>t*t*(3-2*t);
  function octave(x,y,count){
    const u=x*count/n,v=y*count/n,i=Math.floor(u),j=Math.floor(v);
    const dx=fade(u-i),dy=fade(v-j),k=(j+1)%count,l=(i+1)%count;
    return (1-dy)*((1-dx)*lattice[j*n+i]+dx*lattice[j*n+l])
       +dy*((1-dx)*lattice[k*n+i]+dx*lattice[k*n+l]);
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=y*n+x;
    let f=0;
    for(let k=0;k<6;k++)f+=Math.pow(.56,k)*(octave(x,y,4<<k)-.5);
    heights[i]=octave(x,y,16)+.49*octave(x,y,32)+.22*octave(x,y,64)+.09*octave(x,y,128);
    pixels[4*i+2]=T.MathUtils.clamp(128+180*f,0,255);
    pixels[4*i+3]=Math.floor(octave(x,y,32)*255);
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=y*n+x;
    const sx=heights[y*n+((x+1)&mask)]-heights[y*n+((x-1)&mask)];
    const sy=heights[((y+1)&mask)*n+x]-heights[((y-1)&mask)*n+x];
    pixels[4*i]=T.MathUtils.clamp(128+sx*810,0,255);
    pixels[4*i+1]=T.MathUtils.clamp(128+sy*810,0,255);
  }
  const tex=new T.DataTexture(pixels,n,n);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
  tex.generateMipmaps=true;tex.needsUpdate=true;
  return tex;
}
export const field=surfaceField();
export const clock={value:0};
export const sunDirection=new T.Vector3(-.58,.83,.33).normalize();
export const optics={fieldMap:{value:field},marineTime:clock,lightDir:{value:sunDirection}};

export const skyLight=`
uniform sampler2D fieldMap;
uniform vec3 lightDir;
vec3 daylight(vec3 d) {
  float height=max(0.,d.y);
  float glow=pow(max(0.,dot(d,lightDir)),8.);
  vec3 zenith=mix(vec3(.105,.32,.61),vec3(.036,.165,.43),smoothstep(.01,.48,height));
  vec3 air=mix(vec3(.51,.72,.89),zenith,1.-exp(-height*25.));
  vec2 uv=d.xz/(height+.135)*vec2(.137,.119);
  float cloud=texture2D(fieldMap,uv).b*.70+texture2D(fieldMap,uv*3.3+.45).b*.30;
  float lit=texture2D(fieldMap,uv+lightDir.xz*.015).b;
  vec3 light=mix(vec3(.44,.58,.73),vec3(1.48,1.46,1.37),clamp(.64+2.8*(cloud-lit),0.,1.));
  air=mix(air,light,smoothstep(.48,.70,cloud)*smoothstep(.005,.068,height)*.84);
  return air+vec3(1.,.91,.77)*(glow*.24+pow(max(dot(d,lightDir),0.),450.)*3.);
}`;

// Output-space water colour shared by distant geometry, open water and the
// underside of the waves. Directional scattering avoids a flat colour band.
export const waterHaze=`
vec3 deepLight(vec3 ray) {
  float angle=smoothstep(-.53,.53,ray.y);
  float shallow=exp(min(0.,cameraPosition.y)*.032);
  float sunward=pow(max(0.,dot(ray,lightDir)),3.);
  vec3 ambient=mix(vec3(.008,.072,.122),vec3(.043,.458,.569),angle);
  // A refracted cone of sky light, modulated by the surface slopes.
  vec2 shaft=ray.xz/(.55+max(0.,ray.y))*.09+cameraPosition.xz*.00032;
  float radiance=texture2D(fieldMap,shaft).a*.65+texture2D(fieldMap,shaft*2.71).b*.35;
  float strength=smoothstep(-.25,.5,ray.y)*(.22+.78*sunward);
  ambient+=vec3(.12,.28,.28)*(radiance-.4)*strength;
  return ambient*(.53+.58*shallow)+vec3(.08,.22,.19)*sunward*shallow;
}`;
export function atmosphereSky(){
  const mat=new T.ShaderMaterial({
    uniforms:optics,side:T.BackSide,depthWrite:false,depthTest:false,
    vertexShader:`varying vec3 ray;
    void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 ray;
    ${skyLight}
    ${waterHaze}
    void main(){
      vec3 d=normalize(ray);
      gl_FragColor=vec4(daylight(d),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb=mix(gl_FragColor.rgb,deepLight(d),1.-smoothstep(-.4,.2,cameraPosition.y));
    }`
  });
  const sky=new T.Mesh(new T.SphereGeometry(10,32,16),mat);
  sky.renderOrder=-1000;sky.userData.cameraIgnore=true;
  return sky;
}
