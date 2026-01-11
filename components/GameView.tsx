
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { HandTracker } from '../services/handTracker';
import { GameStatus, HandData } from '../types';

interface GameViewProps {
  videoRef: React.RefObject<HTMLVideoElement>;
  status: GameStatus;
  onGameOver: (score: number) => void;
}

const GameView: React.FC<GameViewProps> = ({ videoRef, status, onGameOver }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [score, setScore] = useState(0);
  const scoreRef = useRef(0);
  const targetPos = useRef({ x: 0, y: 0 });
  const handTrackerRef = useRef<HandTracker | null>(null);
  
  // High-performance Constants - Cranked up for intensity
  const INITIAL_OBSTACLE_COUNT = 25;
  const MAX_OBSTACLE_COUNT = 60;
  const BASE_SPEED = 0.55;      // Faster initial speed
  const SPEED_GROWTH = 0.0008;  // Faster difficulty ramp
  const SHOOT_COOLDOWN = 6;     // Rapid fire enabled to handle the swarm
  let shootTimer = 0;

  useEffect(() => {
    if (!containerRef.current || !videoRef.current) return;

    // --- Three.js Setup Optimized for 60FPS ---
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    const renderer = new THREE.WebGLRenderer({ 
      alpha: true, 
      antialias: true, 
      powerPreference: "high-performance",
      precision: "mediump" 
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.2)); 
    containerRef.current.appendChild(renderer.domElement);

    // Lights
    scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    const directionalLight = new THREE.DirectionalLight(0x00ffff, 1.2);
    directionalLight.position.set(5, 10, 7.5);
    scene.add(directionalLight);

    // Aircraft Group
    const aircraft = new THREE.Group();
    const bodyGeo = new THREE.ConeGeometry(0.55, 2.2, 8);
    bodyGeo.rotateX(Math.PI / 2);
    const bodyMat = new THREE.MeshPhongMaterial({ color: 0x222222, shininess: 100 });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    aircraft.add(body);
    
    const wingMat = new THREE.MeshPhongMaterial({ color: 0x00aaff, emissive: 0x002244 });
    const wings = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.07, 0.7), wingMat);
    wings.position.z = -0.2;
    aircraft.add(wings);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.7, 0.5), wingMat);
    tail.position.y = 0.35;
    tail.position.z = -0.8;
    aircraft.add(tail);

    scene.add(aircraft);
    aircraft.position.z = -5;

    // Obstacle Management
    const obstacles: THREE.Mesh[] = [];
    const obsGeo = new THREE.DodecahedronGeometry(0.9, 0);
    const obsMat = new THREE.MeshPhongMaterial({ color: 0xff4400, emissive: 0x330000 });

    const createObstacle = (initial = false) => {
      const obs = new THREE.Mesh(obsGeo, obsMat);
      resetObstacle(obs, initial);
      scene.add(obs);
      obstacles.push(obs);
    };

    function resetObstacle(mesh: THREE.Mesh, initial = false) {
      // Clustering at center using an average of two random numbers (Central Limit Theorem bias)
      const biasX = (Math.random() + Math.random()) / 2 - 0.5;
      const biasY = (Math.random() + Math.random()) / 2 - 0.5;
      
      mesh.position.x = biasX * 18; 
      mesh.position.y = biasY * 14;
      mesh.position.z = initial ? (-20 - Math.random() * 80) : (-120 - Math.random() * 60);
      mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
    }

    // Initialize swarm
    for (let i = 0; i < INITIAL_OBSTACLE_COUNT; i++) {
      createObstacle(true);
    }

    // Particle Starfield
    const starGeo = new THREE.BufferGeometry();
    const starCount = 1200;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount * 3; i++) {
      starPos[i] = (Math.random() - 0.5) * 120;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({ color: 0x88ccff, size: 0.15, transparent: true, opacity: 0.8 });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Laser pool
    const lasers: THREE.Mesh[] = [];
    const laserGeo = new THREE.BoxGeometry(0.14, 0.14, 2.5);
    const laserMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });

    // --- Hand Tracker Setup ---
    const tracker = new HandTracker();
    tracker.onResults((data) => {
      if (status !== GameStatus.PLAYING) return;
      if (data) {
        targetPos.current.x = (data.position.x - 0.5) * 18;
        targetPos.current.y = -(data.position.y - 0.5) * 14;

        if (data.gesture === 'pistol' && shootTimer <= 0) {
          spawnLaser();
          shootTimer = SHOOT_COOLDOWN;
        }
      }
    });

    function spawnLaser() {
      const laser = new THREE.Mesh(laserGeo, laserMat);
      laser.position.copy(aircraft.position);
      scene.add(laser);
      lasers.push(laser);
    }

    tracker.start(videoRef.current);
    handTrackerRef.current = tracker;

    // Animation Loop
    let frameId: number;
    const animate = () => {
      if (status === GameStatus.PLAYING) {
        const currentSpeed = BASE_SPEED + (scoreRef.current * SPEED_GROWTH);
        const desiredObsCount = Math.min(
          MAX_OBSTACLE_COUNT, 
          INITIAL_OBSTACLE_COUNT + Math.floor(scoreRef.current / 500)
        );
        
        if (obstacles.length < desiredObsCount) {
          createObstacle();
        }

        // Smooth Aircraft Movement
        const lerpFactor = 0.18; 
        aircraft.position.x += (targetPos.current.x - aircraft.position.x) * lerpFactor;
        aircraft.position.y += (targetPos.current.y - aircraft.position.y) * lerpFactor;
        
        aircraft.rotation.z = (targetPos.current.x - aircraft.position.x) * -0.6;
        aircraft.rotation.x = (targetPos.current.y - aircraft.position.y) * 0.25;

        // Obstacle Simulation
        for (let i = 0; i < obstacles.length; i++) {
          const obs = obstacles[i];
          obs.position.z += currentSpeed;
          obs.rotation.y += 0.05;
          obs.rotation.x += 0.02;

          if (obs.position.distanceTo(aircraft.position) < 1.45) {
            onGameOver(scoreRef.current);
          }

          if (obs.position.z > 10) {
            resetObstacle(obs);
            scoreRef.current += 10;
            setScore(scoreRef.current);
          }
        }

        // Projectile Simulation
        for (let i = lasers.length - 1; i >= 0; i--) {
          const laser = lasers[i];
          laser.position.z -= 4.0; // Extremely fast lasers

          let hit = false;
          for (let j = 0; j < obstacles.length; j++) {
            const obs = obstacles[j];
            if (laser.position.distanceTo(obs.position) < 2.5) {
              resetObstacle(obs);
              hit = true;
              scoreRef.current += 50;
              setScore(scoreRef.current);
              createExplosion(obs.position);
              break;
            }
          }

          if (laser.position.z < -200 || hit) {
            scene.remove(laser);
            lasers.splice(i, 1);
          }
        }

        if (shootTimer > 0) shootTimer--;
        
        stars.position.z += currentSpeed * 3;
        if (stars.position.z > 60) stars.position.z = -60;
      }

      renderer.render(scene, camera);
      frameId = requestAnimationFrame(animate);
    };
    animate();

    function createExplosion(pos: THREE.Vector3) {
      const flashGeo = new THREE.SphereGeometry(1.8, 8, 8);
      const flashMat = new THREE.MeshBasicMaterial({ color: 0xffcc00, transparent: true, opacity: 0.9 });
      const flash = new THREE.Mesh(flashGeo, flashMat);
      flash.position.copy(pos);
      scene.add(flash);
      setTimeout(() => scene.remove(flash), 40);
    }

    const handleResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.dispose();
      if (containerRef.current) {
        containerRef.current.innerHTML = '';
      }
    };
  }, [status, videoRef, onGameOver]);

  return (
    <>
      <div ref={containerRef} className="absolute inset-0 z-10 pointer-events-none" />
      
      {/* HUD */}
      {status === GameStatus.PLAYING && (
        <div className="absolute top-8 left-8 z-20 pointer-events-none flex flex-col gap-3">
          <div className="bg-black/80 backdrop-blur-xl border-l-4 border-cyan-500 p-5 rounded-r-xl shadow-[0_0_40px_rgba(6,182,212,0.4)]">
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse"></span>
              <p className="text-[10px] font-black text-cyan-400 uppercase tracking-[0.3em]">System Overdrive</p>
            </div>
            <p className="text-6xl font-black text-white drop-shadow-lg italic tracking-tighter">
              {score.toLocaleString()}
            </p>
          </div>
          
          <div className="flex items-center gap-4 bg-black/40 px-4 py-2 rounded-lg backdrop-blur-sm border border-white/10">
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Warp Factor</p>
            <div className="flex gap-1">
              {[...Array(5)].map((_, i) => (
                <div 
                  key={i} 
                  className={`w-4 h-2 rounded-full transition-all duration-300 ${
                    score > i * 1500 ? 'bg-red-500 shadow-[0_0_12px_rgba(239,68,68,0.9)]' : 'bg-white/10'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Targetting System */}
      {status === GameStatus.PLAYING && (
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-20">
           <div className="w-24 h-24 border border-cyan-500/30 rounded-full relative">
              <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[2px] h-8 bg-cyan-500 shadow-[0_0_15px_rgba(6,182,212,1)]"></div>
              <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[2px] h-8 bg-cyan-500 shadow-[0_0_15px_rgba(6,182,212,1)]"></div>
              <div className="absolute left-0 top-1/2 -translate-y-1/2 w-8 h-[2px] bg-cyan-500 shadow-[0_0_15px_rgba(6,182,212,1)]"></div>
              <div className="absolute right-0 top-1/2 -translate-y-1/2 w-8 h-[2px] bg-cyan-500 shadow-[0_0_15px_rgba(6,182,212,1)]"></div>
              <div className="absolute inset-8 border border-red-500/50 rounded-full animate-pulse"></div>
           </div>
        </div>
      )}
    </>
  );
};

export default GameView;
