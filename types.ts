
export interface Point {
  x: number;
  y: number;
  z: number;
}

export interface HandData {
  landmarks: Point[];
  gesture: 'none' | 'pistol' | 'fist';
  position: Point; // Hand centroid or palm base
}

export enum GameStatus {
  LOADING = 'LOADING',
  START = 'START',
  PLAYING = 'PLAYING',
  GAMEOVER = 'GAMEOVER'
}
