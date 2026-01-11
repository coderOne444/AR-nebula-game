
import React, { useEffect, useRef, useState } from 'react';
import { GameStatus } from './types';
import GameView from './components/GameView';

const App: React.FC = () => {
  const [status, setStatus] = useState<GameStatus>(GameStatus.LOADING);
  const [score, setScore] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    // Check if scripts are loaded
    const checkLoaded = setInterval(() => {
      if ((window as any).Hands && (window as any).Camera) {
        setStatus(GameStatus.START);
        clearInterval(checkLoaded);
      }
    }, 500);
    return () => clearInterval(checkLoaded);
  }, []);

  const handleStart = () => {
    setStatus(GameStatus.PLAYING);
    setScore(0);
  };

  const handleGameOver = (finalScore: number) => {
    setScore(finalScore);
    setStatus(GameStatus.GAMEOVER);
  };

  return (
    <div className="relative w-full h-screen bg-black overflow-hidden font-sans text-white">
      {/* Background Video (AR) */}
      <video
        ref={videoRef}
        className="absolute inset-0 w-full h-full object-cover opacity-40 mirror"
        playsInline
        muted
        style={{ transform: 'scaleX(-1)' }}
      />

      {/* Game Content */}
      {status !== GameStatus.LOADING && (
        <GameView 
          videoRef={videoRef} 
          status={status} 
          onGameOver={handleGameOver}
        />
      )}

      {/* Overlays */}
      {status === GameStatus.LOADING && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black">
          <div className="w-16 h-16 border-4 border-cyan-500 border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="text-xl font-bold tracking-widest text-cyan-400">LOADING NEBULA ASSETS...</p>
          <p className="text-xs text-gray-500 mt-2 italic">Initializing MediaPipe Hand Tracking...</p>
        </div>
      )}

      {status === GameStatus.START && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/80 backdrop-blur-md">
          <h1 className="text-6xl font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-600 mb-6 drop-shadow-2xl">
            NEBULA NAVIGATOR
          </h1>
          <div className="max-w-md text-center space-y-4 mb-8">
            <p className="text-lg text-gray-300">Control your aircraft with your <span className="text-cyan-400 font-bold">Hand Position</span>.</p>
            <p className="text-lg text-gray-300">Form a <span className="text-red-400 font-bold">Pistol Gesture</span> (Thumb & Index) to <span className="text-red-500 font-bold underline">SHOOT</span> incoming obstacles!</p>
            <p className="text-sm text-gray-500 italic">Ensure your camera is active and you are in a well-lit area.</p>
          </div>
          <button 
            onClick={handleStart}
            className="px-12 py-4 bg-cyan-600 hover:bg-cyan-500 rounded-full font-bold text-xl transition-all hover:scale-105 active:scale-95 shadow-[0_0_20px_rgba(6,182,212,0.5)]"
          >
            ENGAGE ENGINES
          </button>
        </div>
      )}

      {status === GameStatus.GAMEOVER && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/90">
          <h2 className="text-7xl font-black text-red-600 mb-2">MISSION FAILED</h2>
          <p className="text-3xl font-light text-cyan-400 mb-8 tracking-[0.2em]">SCORE: {score}</p>
          <button 
            onClick={handleStart}
            className="px-12 py-4 bg-red-600 hover:bg-red-500 rounded-full font-bold text-xl transition-all hover:scale-105"
          >
            REDEPLOY
          </button>
        </div>
      )}
    </div>
  );
};

export default App;
