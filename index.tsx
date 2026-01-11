
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

// --- TYPES & CONSTANTS ---

enum GameStatus {
  LOADING = 'LOADING',
  START = 'START',
  PLAYING = 'PLAYING',
  GAMEOVER = 'GAMEOVER'
}

interface HandData {
  landmarks: any[];
  gesture: 'none' | 'pistol' | 'fist';
  position: { x: number; y: number; z: number };
}

// Global MediaPipe Access
declare const Hands: any;
declare const Camera: any;

// --- GESTURE SERVICE ---

class HandTracker {
  private hands: any;
  private camera: any;
  private onResultsCallback: (data: HandData | null) => void = () => {};
  private lastProcessedTime = 0;
  private detectionInterval = 16; // Target high-freq detection

  constructor() {
    this.hands = new Hands({
      locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1646424915/${file}`
    });

    this.hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 0,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5
    });

    this.hands.onResults((results: any) => {
      if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        const landmarks = results.multiHandLandmarks[0];
        const gesture = this.detectGesture(landmarks);
        this.onResultsCallback({
          landmarks,
          gesture,
          position: { x: 1 - landmarks[9].x, y: landmarks[9].y, z: landmarks[9].z }
        });
      } else {
        this.onResultsCallback(null);
      }
    });
  }

  private detectGesture(lm: any[]): 'none' | 'pistol' | 'fist' {
    const indexExt = lm[8].y < lm[6].y;
    const thumbExt = Math.abs(lm[4].x - lm[2].x) > 0.04 || lm[4].y < lm[2].y;
    const middleCurled = lm[12].y > lm[10].y;
    const ringCurled = lm[16].y > lm[14].y;
    const pinkyCurled = lm[20].y > lm[18].y;

    if (indexExt && thumbExt && middleCurled && ringCurled) return 'pistol';
    if (!indexExt && middleCurled && ringCurled && pinkyCurled) return 'fist';
    return 'none';
  }

  public async start(videoElement: HTMLVideoElement) {
    this.camera = new Camera(videoElement, {
      onFrame: async () => {
        const now = performance.now();
        if (now - this.lastProcessedTime >= this.detectionInterval) {
          await this.hands.send({ image: videoElement });
          this.lastProcessedTime = now;
        }
      },
      width: 640,
      height: 480
    });
    return this.camera.start();
  }

  public onResults(callback: (data: HandData | null) => void) {
    this.onResultsCallback = callback;
  }
}

// --- GAME VIEW COMPONENT ---

const GameView: React.FC<{ 
  videoRef: React.RefObject<HTMLVideoElement>, 
  status: GameStatus, 
  onGameOver: (s: number) => void 
}> = ({ videoRef, status, onGameOver }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [score, setScore] = useState(0);
  const scoreRef = useRef(0);
  const targetPos = useRef({ x: 0, y: 0 });
  
  // Dynamic Game Constants
  const INITIAL_COUNT = 25;
  const MAX_COUNT = 65;
  const BASE_SPEED = 0.6;
  const SPEED_GROWTH = 0.001;
  const SHOOT_COOLDOWN = 6;
  let shootTimer = 0;

  useEffect(() => {
    if (!containerRef.current || !videoRef.current || status !== GameStatus.PLAYING) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.2)); 
    containerRef.current.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    const dLight = new THREE.DirectionalLight(0x00ffff, 1.5);
    dLight.position.set(5, 10, 7.5);
    scene.add(dLight);

    // Aircraft
    const aircraft = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.2, 8).rotateX(Math.PI/2), new THREE.MeshPhongMaterial({ color: 0x111111, shininess: 100 }));
    const wings = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.05, 0.8), new THREE.MeshPhongMaterial({ color: 0x00ccff, emissive: 0x001133 }));
    wings.position.z = -0.2;
    aircraft.add(body, wings);
    scene.add(aircraft);
    aircraft.position.z = -5;

    // Obstacles
    const obstacles: THREE.Mesh[] = [];
    const obsGeo = new THREE.DodecahedronGeometry(0.9, 0);
    const obsMat = new THREE.MeshPhongMaterial({ color: 0xff3300, emissive: 0x440000 });

    const createObs = (init = false) => {
      const obs = new THREE.Mesh(obsGeo, obsMat);
      // Center-weighted spawning using Central Limit bias
      const bx = (Math.random() + Math.random()) / 2 - 0.5;
      const by = (Math.random() + Math.random()) / 2 - 0.5;
      obs.position.set(bx * 22, by * 16, init ? (-20 - Math.random() * 80) : (-120 - Math.random() * 60));
      scene.add(obs);
      obstacles.push(obs);
    };

    for(let i=0; i<INITIAL_COUNT; i++) createObs(true);

    // Lasers & Stars
    const lasers: THREE.Mesh[] = [];
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(1500 * 3);
    for(let i=0; i<4500; i++) starPos[i] = (Math.random() - 0.5) * 150;
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x00ffff, size: 0.1, transparent: true, opacity: 0.7 }));
    scene.add(stars);

    // Input Tracking
    const tracker = new HandTracker();
    tracker.onResults(data => {
      if (data) {
        targetPos.current = { x: (data.position.x - 0.5) * 20, y: -(data.position.y - 0.5) * 15, z: 0 };
        if (data.gesture === 'pistol' && shootTimer <= 0) {
          const l = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 3), new THREE.MeshBasicMaterial({ color: 0xff0000 }));
          l.position.copy(aircraft.position);
          scene.add(l);
          lasers.push(l);
          shootTimer = SHOOT_COOLDOWN;
        }
      }
    });
    tracker.start(videoRef.current);

    // Loop
    let frameId: number;
    const animate = () => {
      const curSpeed = BASE_SPEED + (scoreRef.current * SPEED_GROWTH);
      
      // Responsive Lerp
      aircraft.position.x += (targetPos.current.x - aircraft.position.x) * 0.2;
      aircraft.position.y += (targetPos.current.y - aircraft.position.y) * 0.2;
      aircraft.rotation.z = (targetPos.current.x - aircraft.position.x) * -0.6;
      aircraft.rotation.x = (targetPos.current.y - aircraft.position.y) * 0.3;

      // Difficulty Ramp: Add obs
      if (obstacles.length < Math.min(MAX_COUNT, INITIAL_COUNT + scoreRef.current / 400)) createObs();

      // Simulation
      obstacles.forEach(o => {
        o.position.z += curSpeed;
        o.rotation.y += 0.05;
        if (o.position.distanceTo(aircraft.position) < 1.5) onGameOver(scoreRef.current);
        if (o.position.z > 10) {
          const bx = (Math.random() + Math.random()) / 2 - 0.5;
          const by = (Math.random() + Math.random()) / 2 - 0.5;
          o.position.set(bx * 22, by * 16, -110 - Math.random() * 40);
          scoreRef.current += 10;
          setScore(scoreRef.current);
        }
      });

      for (let i = lasers.length - 1; i >= 0; i--) {
        lasers[i].position.z -= 4.5;
        let hit = false;
        for (let j = 0; j < obstacles.length; j++) {
          if (lasers[i].position.distanceTo(obstacles[j].position) < 2.5) {
            const bx = (Math.random() + Math.random()) / 2 - 0.5;
            const by = (Math.random() + Math.random()) / 2 - 0.5;
            obstacles[j].position.set(bx * 22, by * 16, -110 - Math.random() * 40);
            hit = true;
            scoreRef.current += 50;
            setScore(scoreRef.current);
            break;
          }
        }
        if (lasers[i].position.z < -180 || hit) {
          scene.remove(lasers[i]);
          lasers.splice(i, 1);
        }
      }

      if (shootTimer > 0) shootTimer--;
      stars.position.z += curSpeed * 4;
      if (stars.position.z > 70) stars.position.z = -70;

      renderer.render(scene, camera);
      frameId = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      cancelAnimationFrame(frameId);
      renderer.dispose();
      if (containerRef.current) containerRef.current.innerHTML = '';
    };
  }, [status, videoRef, onGameOver]);

  return (
    <>
      <div ref={containerRef} className="absolute inset-0 z-10 pointer-events-none" />
      {status === GameStatus.PLAYING && (
        <div className="absolute top-8 left-8 z-20 pointer-events-none">
          <div className="bg-black/80 backdrop-blur-xl border-l-4 border-cyan-500 p-6 rounded-r-2xl shadow-2xl">
            <p className="text-[10px] font-black text-cyan-400 uppercase tracking-[0.4em] mb-1">Combat Neural Link</p>
            <p className="text-7xl font-black text-white italic tracking-tighter">{score.toLocaleString()}</p>
          </div>
          <div className="mt-4 flex gap-2">
            {[...Array(5)].map((_, i) => (
              <div key={i} className={`h-1.5 w-10 rounded-full ${score > i * 2000 ? 'bg-red-500 animate-pulse' : 'bg-white/10'}`} />
            ))}
          </div>
        </div>
      )}
    </>
  );
};

// --- MAIN APP COMPONENT ---

const App: React.FC = () => {
  const [status, setStatus] = useState<GameStatus>(GameStatus.LOADING);
  const [score, setScore] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      if ((window as any).Hands && (window as any).Camera) {
        setStatus(GameStatus.START);
        clearInterval(timer);
      }
    }, 500);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="relative w-full h-screen bg-black overflow-hidden font-sans text-white">
      <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover opacity-40" playsInline muted style={{ transform: 'scaleX(-1)' }} />
      
      <GameView videoRef={videoRef} status={status} onGameOver={(s) => { setScore(s); setStatus(GameStatus.GAMEOVER); }} />

      {status === GameStatus.LOADING && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black">
          <div className="w-16 h-16 border-4 border-cyan-500 border-t-transparent rounded-full animate-spin mb-4" />
          <p className="text-xl font-bold tracking-widest text-cyan-400 uppercase">Syncing Nebula...</p>
        </div>
      )}

      {status === GameStatus.START && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/80 backdrop-blur-xl">
          <h1 className="text-8xl font-black text-transparent bg-clip-text bg-gradient-to-br from-cyan-400 via-blue-500 to-purple-600 mb-8 italic">NEBULA NAVIGATOR</h1>
          <div className="bg-white/5 p-8 rounded-3xl border border-white/10 backdrop-blur-md max-w-xl text-center mb-12">
            <p className="text-xl text-gray-300 mb-6 font-light">Control flight with your <span className="text-cyan-400 font-bold">Hand Position</span>.</p>
            <div className="flex items-center justify-center gap-4 text-2xl">
               <span className="p-4 bg-red-500/20 rounded-xl border border-red-500/40 text-red-400 font-bold">PISTOL GESTURE</span>
               <span className="text-gray-500">➜</span>
               <span className="p-4 bg-cyan-500/20 rounded-xl border border-cyan-500/40 text-cyan-400 font-bold">FIRE LASERS</span>
            </div>
          </div>
          <button onClick={() => setStatus(GameStatus.PLAYING)} className="px-16 py-6 bg-cyan-600 hover:bg-cyan-500 rounded-full font-black text-2xl transition-all hover:scale-105 active:scale-95 shadow-[0_0_50px_rgba(6,182,212,0.6)]">ENGAGE ENGINES</button>
        </div>
      )}

      {status === GameStatus.GAMEOVER && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-red-950/90 backdrop-blur-2xl">
          <p className="text-[10px] font-black tracking-[1em] text-red-500 mb-2 uppercase">Core Overload</p>
          <h2 className="text-9xl font-black text-white mb-4 italic tracking-tighter">MISSION FAILED</h2>
          <p className="text-4xl font-light text-cyan-400 mb-12">DATA SYNC: {score.toLocaleString()}</p>
          <button onClick={() => setStatus(GameStatus.PLAYING)} className="px-16 py-6 bg-white text-black hover:bg-cyan-400 rounded-full font-black text-2xl transition-all hover:scale-110">REDEPLOY UNIT</button>
        </div>
      )}
    </div>
  );
};

export default App;
