import { Canvas, useFrame } from '@react-three/fiber'
import { ContactShadows, Float, RoundedBox } from '@react-three/drei'
import { useRef, useState } from 'react'
import type { Group } from 'three'

function Pack({ position, scale = 1 }: { position: [number, number, number]; scale?: number }) {
  const group = useRef<Group>(null)
  useFrame((state) => {
    if (group.current) group.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.35) * 0.12 - 0.18
  })
  return (
    <Float speed={1.1} rotationIntensity={0.08} floatIntensity={0.18}>
      <group ref={group} position={position} scale={scale} rotation={[0.08, -0.18, -0.02]}>
        <RoundedBox args={[2.1, 2.8, 0.72]} radius={0.06} smoothness={3}>
          <meshStandardMaterial color="#e9cc9a" roughness={0.82} />
        </RoundedBox>
        <mesh position={[0, 0.72, 0.367]} scale={[0.72, 0.16, 0.01]}>
          <boxGeometry />
          <meshStandardMaterial color="#6b2a14" />
        </mesh>
        <mesh position={[0, 0.18, 0.369]} scale={[0.82, 0.32, 0.01]}>
          <boxGeometry />
          <meshStandardMaterial color="#f7e8c7" />
        </mesh>
        {[-0.58, 0.58].map((x) => (
          <mesh key={x} position={[x, 0.18, 0.38]} scale={[0.16, 0.42, 0.01]}>
            <sphereGeometry args={[1, 12, 8]} />
            <meshStandardMaterial color="#3c8a1e" />
          </mesh>
        ))}
        <mesh position={[0, -0.95, 0.375]} scale={[0.62, 0.11, 0.01]}>
          <boxGeometry />
          <meshStandardMaterial color="#6b2a14" />
        </mesh>
        <mesh position={[0, -1.18, 0.37]} scale={[0.32, 0.12, 0.01]}>
          <circleGeometry args={[1, 24]} />
          <meshStandardMaterial color="#1f5418" />
        </mesh>
      </group>
    </Float>
  )
}

export function HeroScene() {
  return (
    <Canvas dpr={[1, 1.5]} camera={{ position: [0, 1.2, 7], fov: 34 }} gl={{ alpha: true, antialias: true }}>
      <ambientLight intensity={1.7} />
      <directionalLight position={[4, 7, 5]} intensity={2.4} color="#fff1cb" />
      <pointLight position={[-4, 2, 3]} intensity={0.8} color="#77a85b" />
      <Pack position={[-1.55, -0.1, 0]} scale={0.82} />
      <Pack position={[1.25, 0.12, -0.3]} scale={1.02} />
      {[[-2.2, -1.55, 0.5], [-1.7, -1.62, 0.8], [0.7, -1.58, 0.6], [1.5, -1.54, 0.3]].map((position, index) => (
        <mesh key={index} position={position as [number, number, number]} rotation={[index * 0.7, index, 0]} castShadow>
          <dodecahedronGeometry args={[0.28, 0]} />
          <meshStandardMaterial color="#b8673a" roughness={1} />
        </mesh>
      ))}
      <ContactShadows position={[0, -1.88, 0]} opacity={0.42} scale={7} blur={2.5} far={2.5} />
    </Canvas>
  )
}

export function TouchClayScene() {
  const [squished, setSquished] = useState(false)
  return (
    <Canvas dpr={[1, 1.5]} camera={{ position: [0, 1, 5], fov: 38 }} gl={{ alpha: true, antialias: true }}>
      <ambientLight intensity={1.8} />
      <directionalLight position={[3, 5, 4]} intensity={2.2} />
      <group
        onPointerDown={() => setSquished(true)}
        onPointerUp={() => setSquished(false)}
        onPointerLeave={() => setSquished(false)}
      >
        <mesh position={[0, -0.15, 0]} scale={squished ? [1.3, 0.46, 1.3] : [1, 0.75, 1]} castShadow>
          <dodecahedronGeometry args={[0.9, 1]} />
          <meshStandardMaterial color="#b8673a" roughness={0.95} />
        </mesh>
        {squished && [[-0.8, 0.8, 0], [0.7, 1.05, 0.2], [0, 1.25, -0.4]].map((position, index) => (
          <mesh key={index} position={position as [number, number, number]}>
            <sphereGeometry args={[0.07, 12, 8]} />
            <meshStandardMaterial color="#88b8d2" transparent opacity={0.9} />
          </mesh>
        ))}
      </group>
      <mesh position={[0, -0.85, 0]} scale={[1.65, 0.25, 1.65]} receiveShadow>
        <cylinderGeometry args={[1, 1.15, 0.5, 32]} />
        <meshStandardMaterial color="#d29a61" roughness={0.8} />
      </mesh>
      <ContactShadows position={[0, -1.1, 0]} opacity={0.4} scale={5} blur={2} />
    </Canvas>
  )
}
