import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import * as THREE from 'three'

type LivingSoilExperienceProps = {
  containerRef: RefObject<HTMLElement | null>
  content: Record<string, string>
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value))
const smooth = (value: number) => {
  const t = clamp01(value)
  return t * t * (3 - 2 * t)
}

function getLogoPoints() {
  const canvas = document.createElement('canvas')
  canvas.width = 1100
  canvas.height = 520
  const context = canvas.getContext('2d')
  if (!context) return []

  context.fillStyle = '#fff'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.font = '700 174px Georgia, serif'
  context.fillText('Bhoomi', 550, 185)
  const bhoomiStart = (canvas.width - context.measureText('Bhoomi').width) / 2
  const iCenter = bhoomiStart + context.measureText('Bhoom').width + context.measureText('i').width / 2
  context.beginPath()
  context.moveTo(iCenter, 116)
  context.bezierCurveTo(iCenter - 46, 99, iCenter - 38, 63, iCenter - 7, 62)
  context.bezierCurveTo(iCenter + 2, 79, iCenter - 3, 104, iCenter, 116)
  context.moveTo(iCenter + 4, 116)
  context.bezierCurveTo(iCenter + 13, 75, iCenter + 47, 59, iCenter + 58, 76)
  context.bezierCurveTo(iCenter + 53, 101, iCenter + 26, 116, iCenter + 4, 116)
  context.fill()
  context.font = 'italic 700 170px Georgia, serif'
  context.fillText('Clay', 550, 355)
  context.beginPath()
  context.moveTo(215, 437)
  context.quadraticCurveTo(550, 493, 885, 437)
  context.lineWidth = 9
  context.stroke()

  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
  const points: Array<[number, number]> = []
  for (let y = 30; y < canvas.height - 30; y += 11) {
    for (let x = 25; x < canvas.width - 25; x += 11) {
      if (pixels[(y * canvas.width + x) * 4 + 3] > 128) {
        points.push([(x / canvas.width - 0.5) * 9.3, (0.5 - y / canvas.height) * 4.35])
      }
    }
  }
  for (let i = points.length - 1; i > 0; i--) {
    const swap = Math.floor(Math.random() * (i + 1))
    ;[points[i], points[swap]] = [points[swap], points[i]]
  }
  return points
}

const grainVertexShader = `
  attribute vec3 aStart;
  attribute vec3 aLogo;
  attribute vec3 aScatter;
  attribute float aSeed;
  uniform float uProgress;
  uniform float uTime;
  uniform vec2 uPointer;
  uniform float uPointerActive;
  uniform float uScale;
  uniform float uLogoScale;
  varying float vSeed;
  varying float vLight;

  float ease(float x) {
    x = clamp(x, 0.0, 1.0);
    return x * x * (3.0 - 2.0 * x);
  }

  void main() {
    float intro = ease(uProgress / 0.27);
    float gather = ease((uProgress - 0.27) / 0.36);
    float scatter = ease((uProgress - 0.69) / 0.25);
    vec3 position = mix(aStart, aLogo * uLogoScale, gather);
    position = mix(position, aScatter, scatter);
    position.y += sin(uTime * 1.4 + aSeed * 9.0) * 0.025 * gather * (1.0 - scatter);
    position.y = mix(position.y, aStart.y, (1.0 - intro) * 0.08);

    vec2 delta = position.xy - uPointer;
    float distanceToPointer = length(delta);
    float push = max(0.0, 1.15 - distanceToPointer) * uPointerActive;
    position.xy += normalize(delta + vec2(0.0001)) * push;
    position.z += push * 0.18 + sin(uTime * 2.0 + aSeed * 17.0) * 0.035;

    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewPosition;
    gl_PointSize = clamp((uScale * (0.72 + fract(aSeed * 83.1) * 0.72)) * (38.0 / -viewPosition.z), 1.5, 10.0);
    vSeed = aSeed;
    vLight = 0.62 + 0.38 * sin(uTime * 1.7 + aSeed * 31.0);
  }
`

const grainFragmentShader = `
  precision mediump float;
  varying float vSeed;
  varying float vLight;

  void main() {
    vec2 point = gl_PointCoord - 0.5;
    float radius = length(point);
    if (radius > 0.5) discard;
    float grain = smoothstep(0.5, 0.08, radius);
    vec3 darkClay = vec3(0.40, 0.19, 0.10);
    vec3 warmClay = vec3(0.78, 0.43, 0.25);
    vec3 leafGlow = vec3(0.35, 0.62, 0.20);
    float greenMix = step(0.94, fract(vSeed * 19.7)) * 0.25;
    vec3 color = mix(darkClay, warmClay, fract(vSeed * 47.2));
    color = mix(color, leafGlow, greenMix);
    color *= 0.72 + grain * vLight * 0.55;
    gl_FragColor = vec4(color, grain);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

function Grains({ progress, reducedMotion }: { progress: number; reducedMotion: boolean }) {
  const mobile = typeof window !== 'undefined' && window.matchMedia('(max-width: 700px)').matches
  const grainCount = mobile ? 620 : 1450
  const pointer = useRef(new THREE.Vector2(100, 100))
  const pointerActive = useRef(0)
  const grainMaterial = useRef<THREE.ShaderMaterial>(null)
  const impactGrain = useRef<THREE.Mesh>(null)
  const shockwave = useRef<THREE.Mesh>(null)
  const shockwaveMaterial = useRef<THREE.MeshBasicMaterial>(null)
  const { viewport } = useThree()
  const logoPoints = useMemo(getLogoPoints, [])
  const geometry = useMemo(() => {
    const positions = new Float32Array(grainCount * 3)
    const start = new Float32Array(grainCount * 3)
    const logo = new Float32Array(grainCount * 3)
    const scatter = new Float32Array(grainCount * 3)
    const seeds = new Float32Array(grainCount)

    for (let i = 0; i < grainCount; i++) {
      const offset = i * 3
      const seed = Math.random() * 100
      const x = (Math.random() - 0.5) * 12
      const y = -2.55 + Math.random() * 2.2
      start[offset] = x
      start[offset + 1] = y
      start[offset + 2] = (Math.random() - 0.5) * 0.8
      positions[offset] = x
      positions[offset + 1] = y
      positions[offset + 2] = start[offset + 2]

      const point = logoPoints[i % Math.max(1, logoPoints.length)] || [0, 0]
      logo[offset] = point[0]
      logo[offset + 1] = point[1]
      logo[offset + 2] = (Math.random() - 0.5) * 0.24

      const direction = Math.sign(x || 1)
      scatter[offset] = direction * (6.2 + Math.random() * 2.8)
      scatter[offset + 1] = (Math.random() - 0.5) * 6
      scatter[offset + 2] = (Math.random() - 0.5) * 1.2
      seeds[i] = seed
    }
    const buffer = new THREE.BufferGeometry()
    buffer.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    buffer.setAttribute('aStart', new THREE.BufferAttribute(start, 3))
    buffer.setAttribute('aLogo', new THREE.BufferAttribute(logo, 3))
    buffer.setAttribute('aScatter', new THREE.BufferAttribute(scatter, 3))
    buffer.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))
    return buffer
  }, [grainCount, logoPoints])

  useFrame((state) => {
    const elapsed = state.clock.elapsedTime
    const impact = reducedMotion ? 1 : smooth(elapsed / 1.45)
    if (grainMaterial.current) {
      grainMaterial.current.uniforms.uProgress.value = progress
      grainMaterial.current.uniforms.uTime.value = reducedMotion ? 0 : elapsed
      grainMaterial.current.uniforms.uPointer.value.copy(pointer.current)
      grainMaterial.current.uniforms.uPointerActive.value = pointerActive.current
      grainMaterial.current.uniforms.uScale.value = Math.min(1, viewport.width / 7)
      grainMaterial.current.uniforms.uLogoScale.value = Math.min(viewport.width / 10.1, viewport.height / 5.2)
    }
    if (impactGrain.current) impactGrain.current.position.y = THREE.MathUtils.lerp(3.4, -2.45, impact)
    if (shockwave.current) shockwave.current.scale.setScalar(0.1 + impact * 4.4)
    if (shockwaveMaterial.current) {
      shockwaveMaterial.current.opacity = 0.68 * (1 - smooth((elapsed - 1.7) / 2.4)) * (1 - smooth((progress - 0.69) / 0.25))
    }
  })

  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <>
      <points geometry={geometry} frustumCulled={false}>
        <shaderMaterial
          ref={grainMaterial}
          vertexShader={grainVertexShader}
          fragmentShader={grainFragmentShader}
          transparent
          depthWrite={false}
          uniforms={{
            uProgress: { value: progress },
            uTime: { value: 0 },
            uPointer: { value: new THREE.Vector2(100, 100) },
            uPointerActive: { value: 0 },
            uScale: { value: 1 },
            uLogoScale: { value: 1 },
          }}
        />
      </points>
      <mesh ref={impactGrain} position={[0, 3.4, 0]}>
        <sphereGeometry args={[0.13, 12, 8]} />
        <meshStandardMaterial color="#ffd18a" emissive="#ff9e43" emissiveIntensity={2.2} />
      </mesh>
      <mesh ref={shockwave} position={[0, -2.55, -0.02]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.92, 1, 64]} />
        <meshBasicMaterial ref={shockwaveMaterial} color="#7bb64b" transparent opacity={0.68} side={THREE.DoubleSide} />
      </mesh>
      <mesh
        position={[0, 0, -0.6]}
        onPointerMove={(event) => {
          pointer.current.set(event.point.x, event.point.y)
          pointerActive.current = 1
        }}
        onPointerLeave={() => { pointerActive.current = 0 }}
        onPointerDown={(event) => {
          event.stopPropagation()
          pointer.current.set(event.point.x, event.point.y)
          pointerActive.current = 1
        }}
        onPointerUp={() => { pointerActive.current = 0 }}
      >
        <planeGeometry args={[viewport.width * 1.4, viewport.height * 1.4]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </>
  )
}

function WebGLScene({ progress, reducedMotion }: { progress: number; reducedMotion: boolean }) {
  return (
    <Canvas
      dpr={[1, 1.2]}
      camera={{ position: [0, 0, 9.5], fov: 47 }}
      gl={{ antialias: false, alpha: false, powerPreference: 'low-power' }}
      onCreated={({ gl }) => {
        gl.setClearColor('#07100b', 1)
        gl.toneMapping = THREE.ACESFilmicToneMapping
        gl.toneMappingExposure = 1.15
      }}
    >
      <ambientLight intensity={0.35} />
      <pointLight position={[0, 3.8, 3]} color="#b4e17c" intensity={20} distance={13} />
      <pointLight position={[-3, -1.7, 2]} color="#dc783d" intensity={7} distance={9} />
      <Grains progress={progress} reducedMotion={reducedMotion} />
    </Canvas>
  )
}

export default function LivingSoilExperience({ containerRef, content }: LivingSoilExperienceProps) {
  const [progress, setProgress] = useState(0)
  const [webglAvailable, setWebglAvailable] = useState(false)

  useEffect(() => {
    try {
      const canvas = document.createElement('canvas')
      setWebglAvailable(Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl')))
    } catch {
      setWebglAvailable(false)
    }
  }, [])

  useEffect(() => {
    const element = containerRef.current
    if (!element) return
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const bounds = element.getBoundingClientRect()
        const scrollable = Math.max(1, element.offsetHeight - window.innerHeight)
        setProgress(clamp01(-bounds.top / scrollable))
      })
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [containerRef])

  const phase = progress < 0.31 ? 0 : progress < 0.68 ? 1 : 2
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  return (
    <section className={`living-scroll${webglAvailable ? '' : ' no-webgl'}`} id="home" ref={containerRef as RefObject<HTMLElement>}>
      <div className={`living-sticky phase-${phase}`}>
        <div className="living-fallback" aria-hidden="true" />
        {webglAvailable && <WebGLScene progress={progress} reducedMotion={reduceMotion} />}
        <div className="living-vignette" />
        <div className={`living-caption caption-arrival ${phase === 0 ? 'is-visible' : ''}`}>
          <span className="living-kicker">{content.hero_malayalam || 'ജീവനുള്ള മണ്ണ്'}</span>
          <h1>{content.hero_tagline || <>One grain.<br /><em>A world awakens.</em></>}</h1>
          <p>Scroll to discover the living earth.</p>
        </div>
        <div className={`living-caption caption-logo ${phase === 1 ? 'is-visible' : ''}`}>
          <span className="living-kicker">പ്രകൃതിയിൽ നിന്ന് നിങ്ങളിലേക്ക്</span>
          <h2>Born from the earth.</h2>
        </div>
        <div className={`living-pack reveal-pack ${phase === 2 ? 'is-visible' : ''}`}>
          <img src="/bhoomi-pack.jpg" alt="Bhoomi Clay Natural Dry Clay 500 g and 1 kg packs" />
          <div className="pack-caption"><span>100% NATURAL</span><h2>Earth’s goodness<br />in every pack.</h2><p>Natural Dry Clay · 500 g &amp; 1 kg</p></div>
        </div>
        <a className="living-shop button primary" href="#products">Shop now <span>→</span></a>
        <div className="living-progress"><span style={{ transform: `scaleX(${progress})` }} /></div>
      </div>
    </section>
  )
}
