
import { HandData } from '../types';

// Global access to MediaPipe classes from index.html scripts
declare const Hands: any;
declare const Camera: any;

export class HandTracker {
  private hands: any;
  private camera: any;
  private onResultsCallback: (data: HandData | null) => void = () => {};
  private lastProcessedTime = 0;
  private detectionInterval = 33; // Target ~30fps for detection to save CPU for rendering

  constructor() {
    this.hands = new Hands({
      locateFile: (file: string) => {
        return `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1646424915/${file}`;
      }
    });

    this.hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 0, // Lower complexity for better performance
      minDetectionConfidence: 0.6,
      minTrackingConfidence: 0.6
    });

    this.hands.onResults((results: any) => {
      try {
        if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
          const landmarks = results.multiHandLandmarks[0];
          const gesture = this.detectGesture(landmarks);
          // Position is inverted horizontally for a "mirror" feel in AR
          const position = {
            x: 1 - landmarks[9].x, // Middle finger MCP as center
            y: landmarks[9].y,
            z: landmarks[9].z
          };
          
          this.onResultsCallback({
            landmarks,
            gesture,
            position
          });
        } else {
          this.onResultsCallback(null);
        }
      } catch (err) {
        console.error("Gesture processing error:", err);
      }
    });
  }

  private detectGesture(lm: any[]): 'none' | 'pistol' | 'fist' {
    // 0: Wrist, 4: Thumb Tip, 8: Index Tip, 12: Middle Tip, 16: Ring Tip, 20: Pinky Tip
    const indexExtended = lm[8].y < lm[6].y;
    const thumbExtended = Math.abs(lm[4].x - lm[2].x) > 0.05 || lm[4].y < lm[2].y;
    const middleCurled = lm[12].y > lm[10].y;
    const ringCurled = lm[16].y > lm[14].y;
    const pinkyCurled = lm[20].y > lm[18].y;

    // Pistol: Index and Thumb out, others curled
    if (indexExtended && thumbExtended && middleCurled && ringCurled) {
      return 'pistol';
    }

    // Fist: All fingers curled
    const allCurled = !indexExtended && middleCurled && ringCurled && pinkyCurled;
    if (allCurled) return 'fist';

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
