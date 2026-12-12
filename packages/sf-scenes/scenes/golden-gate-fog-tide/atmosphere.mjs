import {
  BackSide, Color, Matrix4, Mesh, PlaneGeometry, ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial,
  CanvasTexture, Vector3,
} from 'three';

const noise = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.0),f.x),f.y);
  }
  float clouds(vec2 p) {
    return noise(p)*0.55 + noise(p*2.07)*0.28 + noise(p*4.13)*0.12 + noise(p*8.21)*0.05;
  }
`;

const sky = `
  vec3 sunDir = normalize(vec3(-0.42, 0.17, -0.90));
  vec3 skyColor(vec3 ray, float weather) {
    float height = max(0.0, ray.y);
    float haze = exp(-height*8.0);
    vec3 clear = mix(vec3(0.035,0.23,0.49), vec3(0.67,0.76,0.74), haze);
    vec3 gray = mix(vec3(0.20,0.29,0.36), vec3(0.57,0.65,0.68), haze);
    float cloud = clouds(ray.xz/(max(0.11,height)+0.13)*3.7 + vec2(3.4,-9.5));
    clear = mix(clear, vec3(0.92,0.89,0.79), smoothstep(0.51,0.76,cloud)*smoothstep(0.0,0.20,height)*0.44);
    gray += (cloud-0.5)*0.22;
    float sun = max(0.0,dot(ray,sunDir));
    return mix(clear, gray, weather) + vec3(0.68,0.37,0.11)*(pow(sun,34.0)*0.54+pow(sun,820.0)*1.25)*(1.0-weather);
  }
`;

const worldVertex = `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position,1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

function finish(rgb) {
  return `gl_FragColor = vec4(${rgb}, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  `;
}

const fogPaths = ['offshore', 'west', 'centre', 'east', 'wisp', 'foreground'];
const beaconPaths = ['north', 'south'];
const weatherPath = '/ch/weather-clock/value';

export function addAtmosphere(adapter, camera) {
  const { scene } = adapter;
  const weather = { value: 0 };
  const seaTint = { value: new Color() };
  const time = { value: 0 };
  const dome = new Mesh(new SphereGeometry(2300, 32, 16), new ShaderMaterial({
    uniforms: { weather }, vertexShader: worldVertex, side: BackSide, depthWrite: false,
    fragmentShader: `
      uniform float weather;
      varying vec3 vWorld;
      ${noise}
      ${sky}
      void main() { ${finish('skyColor(normalize(vWorld-cameraPosition), weather)')} }
    `,
  }));
  dome.renderOrder = -2;
  scene.add(dome);

  const water = new Mesh(new PlaneGeometry(3600, 3600), new ShaderMaterial({
    uniforms: { weather, seaTint, time }, vertexShader: worldVertex,
    fragmentShader: `
      uniform float weather, time;
      uniform vec3 seaTint;
      varying vec3 vWorld;
      ${noise}
      ${sky}
      float filteredRipple(float phase) {
        float radiansPerPixel = length(vec2(dFdx(phase),dFdy(phase)));
        return sin(phase)*(1.0-smoothstep(1.0,2.8,radiansPerPixel));
      }
      void main() {
        vec2 p = vWorld.xz;
        vec3 eye = normalize(cameraPosition-vWorld);
        float detail = 1.0-smoothstep(62.0,550.0,length(cameraPosition-vWorld));
        float warp = noise(p*0.066)*5.2;
        float a = filteredRipple(dot(p,vec2(0.54,1.32))+time*2.1+warp);
        float b = filteredRipple(dot(p,vec2(-0.78,2.77))-time*2.9-warp*0.78);
        float c = filteredRipple(dot(p,vec2(1.56,3.89))+time*1.4 + noise(p*0.10)*4.0);
        vec3 normal = normalize(vec3((a*0.023+b*0.010+c*0.014)*detail,1.0,(a*0.044+b*0.039+c*0.026)*detail));
        vec3 reflected = reflect(-eye,normal);
        float fresnel = pow(1.0-max(0.0,dot(normal,eye)),4.0);
        float glint = pow(max(0.0,dot(reflected,sunDir)),175.0) * detail * (1.0-weather);
        float ripple = (a*0.005 + b*0.008 + c*0.004)*detail;
        vec3 deep = mix(vec3(0.022,0.089,0.109), seaTint*0.39, 0.62) + ripple;
        vec3 color = mix(deep, skyColor(reflected,weather), 0.11+0.78*fresnel);
        color += vec3(1.0,0.69,0.34)*glint*0.75;
        color = mix(color, skyColor(vec3(-eye.x,0.0,-eye.z),weather), smoothstep(130.0,790.0,length(cameraPosition-vWorld)));
        ${finish('color')}
      }
    `,
  }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.015;
  scene.add(water);

  const volume = new SphereGeometry(1, 32, 20);
  const fog = fogPaths.map((name, index) => {
    const material = new ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { eye: { value: new Vector3() }, density: { value: 0 }, time, phase: { value: index * 8.3 } },
      vertexShader: `
        varying vec3 local;
        void main() { local = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
      `,
      fragmentShader: `
        uniform vec3 eye;
        uniform float density, time, phase;
        varying vec3 local;
        ${noise}
        void main() {
          vec3 direction = normalize(local-eye);
          float span = max(0.0, -2.0*dot(local,direction));
          float optical = 0.0;
          for (int i=0; i<8; i++) {
            vec3 p = local + direction*span*(float(i)+0.5)/8.0;
            float edge = smoothstep(0.0,0.57,1.0-dot(p,p));
            float billow = clouds(p.xz*4.0 + vec2(p.y*1.7+phase-time*0.12,p.y*1.9+time*0.07));
            optical += edge*smoothstep(0.21,0.63,billow)*(1.0-p.y*0.21);
          }
          float alpha = 1.0-exp(-optical*span*density*0.52);
          gl_FragColor = vec4(mix(vec3(0.54,0.64,0.69),vec3(0.83,0.87,0.87),smoothstep(-0.8,0.8,local.y)),alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const mesh = new Mesh(volume, material);
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = index + 2;
    scene.add(mesh);
    return { path: `/obj/fog-${name}`, mesh };
  });

  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = 64;
  const ctx = glowCanvas.getContext('2d');
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, '#fff6d1');
  glow.addColorStop(0.20, '#ffbd67b0');
  glow.addColorStop(0.54, '#ff7a2944');
  glow.addColorStop(1, '#ff651500');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  const map = new CanvasTexture(glowCanvas);
  const beacons = beaconPaths.map(name => {
    const sprite = new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
    sprite.renderOrder = 9;
    scene.add(sprite);
    return { path: `/obj/${name}-beacon`, sprite };
  });

  const inverse = new Matrix4();
  const eye = new Vector3();
  return snapshot => {
    weather.value = snapshot.channels[weatherPath];
    time.value = snapshot.time;
    const samples = new Map(snapshot.objects.map(sample => [sample.path, sample]));
    seaTint.value.fromArray(samples.get('/obj/bay').material.diffuse);
    adapter.getObject('/obj/bay').visible = false;
    eye.fromArray(samples.get(camera).camera.position);
    for (const { path, mesh } of fog) {
      const { material, worldMatrix } = samples.get(path);
      adapter.getObject(path).visible = false;
      mesh.visible = material.diffuse[3] > 0;
      mesh.matrix.fromArray(worldMatrix);
      mesh.matrixWorldNeedsUpdate = true;
      mesh.material.uniforms.eye.value.copy(eye).applyMatrix4(inverse.copy(mesh.matrix).invert());
      mesh.material.uniforms.density.value = material.diffuse[3];
    }
    for (const { path, sprite } of beacons) {
      const { material, worldMatrix } = samples.get(path);
      const pulse = (material.emission[0]-0.25)/4.15;
      sprite.position.fromArray(worldMatrix, 12);
      sprite.scale.setScalar(2.2 + 5 * pulse);
      sprite.material.opacity = 0.24 + pulse * 0.76;
    }
  };
}

export function createAtmospherePlugin(adapter, camera) {
  const update = addAtmosphere(adapter, camera);
  return {
    name: 'golden-gate-atmosphere',
    overrides: { sky: true },
    beforeScene({ snapshot }) {
      if (snapshot) update(snapshot);
    },
  };
}
