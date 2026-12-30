import * as poseDetection from '@tensorflow-models/pose-detection';
import '@tensorflow/tfjs-backend-webgl';
import * as tf from '@tensorflow/tfjs-core';

let detector: poseDetection.PoseDetector | null = null;
let initPromise: Promise<poseDetection.PoseDetector> | null = null;

export async function initDetector(): Promise<poseDetection.PoseDetector> {
  if (detector) return detector;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    await tf.setBackend('webgl');
    await tf.ready();

    const det = await poseDetection.createDetector(
      poseDetection.SupportedModels.MoveNet,
      {
        modelType: poseDetection.movenet.modelType.MULTIPOSE_LIGHTNING,
        enableSmoothing: true,
        minPoseScore: 0.25,
      }
    );
    detector = det;
    return det;
  })();

  return initPromise;
}

export async function detectPoses(
  video: HTMLVideoElement
): Promise<poseDetection.Pose[]> {
  if (!detector) return [];
  try {
    // The AR view uses the environment-facing camera and renders the video
    // without mirroring. Flipping the detector output would offset overlays
    // from the person on the screen.
    return await detector.estimatePoses(video, { flipHorizontal: false });
  } catch {
    return [];
  }
}

export function disposeDetector() {
  if (detector) {
    detector.dispose();
    detector = null;
    initPromise = null;
  }
}

export type Keypoint = poseDetection.Keypoint;
export type Pose = poseDetection.Pose;
