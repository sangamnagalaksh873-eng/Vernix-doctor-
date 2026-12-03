import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { deferPhoto, uploadConfirmedPhoto } from '../api/sessions';
import { Badge } from '../components/ui/Badge';
import { Banner } from '../components/ui/Banner';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Stepper } from '../components/ui/Stepper';
import { assessImagePixels } from '../photoQuality';
import { registerMediaStream } from '../sessionCleanup';
import { useSessionStore } from '../store/useSessionStore';

interface CapturedFrame {
  blob: Blob;
  previewUrl: string;
  quality: 'GOOD' | 'POOR';
  reasons: string[];
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('The captured image could not be read.'));
      }
    };
    reader.onerror = () =>
      reject(new Error('The captured image could not be read.'));
    reader.readAsDataURL(blob);
  });
}

function RashCameraPage() {
  const navigate = useNavigate();
  const sessionId = useSessionStore((state) => state.sessionId);
  const videoRef = useRef<HTMLVideoElement>(null);
  const releaseStreamRef = useRef<(() => void) | null>(null);
  const retainedPhotoUrlRef = useRef<string | null>(null);
  const capturedFrameRef = useRef<CapturedFrame | null>(null);
  const mountedRef = useRef(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [capturedFrame, setCapturedFrame] = useState<CapturedFrame | null>(
    null,
  );
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    let disposed = false;
    const videoElement = videoRef.current;
    mountedRef.current = true;
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('This browser does not support camera access.');
      return;
    }

    void navigator.mediaDevices
      .getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      })
      .then((stream) => {
        if (disposed) {
          for (const track of stream.getTracks()) {
            track.stop();
          }
          return;
        }
        releaseStreamRef.current = registerMediaStream(stream);
        if (videoElement) {
          videoElement.srcObject = stream;
          void videoElement.play().catch(() => {
            setCameraError('The camera preview could not be started.');
          });
        }
        setCameraReady(true);
      })
      .catch((cause: unknown) => {
        if (!disposed) {
          setCameraError(
            cause instanceof Error
              ? cause.message
              : 'Camera permission was not granted.',
          );
        }
      });

    return () => {
      disposed = true;
      mountedRef.current = false;
      releaseStreamRef.current?.();
      releaseStreamRef.current = null;
      if (videoElement) {
        videoElement.srcObject = null;
      }
      const currentFrame = capturedFrameRef.current;
      if (
        currentFrame &&
        currentFrame.previewUrl !== retainedPhotoUrlRef.current
      ) {
        URL.revokeObjectURL(currentFrame.previewUrl);
      }
    };
  }, []);

  const updateCapturedFrame = (frame: CapturedFrame | null) => {
    capturedFrameRef.current = frame;
    setCapturedFrame(frame);
  };

  const replaceStoredPhoto = (photoUrl: string | null) => {
    useSessionStore.setState((state) => {
      if (state.photo?.startsWith('blob:') && state.photo !== photoUrl) {
        URL.revokeObjectURL(state.photo);
      }
      return { photo: photoUrl };
    });
  };

  const captureFrame = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCaptureError('Wait for the camera preview before capturing.');
      return;
    }

    const scale = Math.min(
      1,
      1280 / Math.max(video.videoWidth, video.videoHeight),
    );
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      setCaptureError('The camera image could not be analyzed.');
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    const assessment = assessImagePixels(
      imageData.data,
      imageData.width,
      imageData.height,
    );
    canvas.toBlob(
      (blob) => {
        if (!mountedRef.current) {
          return;
        }
        if (!blob) {
          setCaptureError('The camera image could not be captured.');
          return;
        }
        setCaptureError(null);
        updateCapturedFrame({
          blob,
          previewUrl: URL.createObjectURL(blob),
          quality: assessment.quality,
          reasons: assessment.reasons,
        });
        useSessionStore.setState({
          photoQuality: assessment.quality,
          photoQualityReasons: assessment.reasons,
        });
      },
      'image/jpeg',
      0.82,
    );
  };

  const retake = () => {
    if (capturedFrame) {
      URL.revokeObjectURL(capturedFrame.previewUrl);
    }
    updateCapturedFrame(null);
    setCaptureError(null);
  };

  const continueWithoutPhoto = async () => {
    if (!sessionId) {
      return;
    }
    setIsUploading(true);
    setCaptureError(null);
    try {
      await deferPhoto(sessionId);
      if (
        !mountedRef.current ||
        useSessionStore.getState().sessionId !== sessionId
      ) {
        return;
      }
      replaceStoredPhoto(null);
      useSessionStore.setState({
        photoStatus: 'DEFERRED',
        photoQuality: capturedFrame?.quality ?? 'UNASSESSED',
        photoQualityReasons: capturedFrame?.reasons ?? [],
      });
      navigate('/fallback', {
        state: { reasons: capturedFrame?.reasons ?? [] },
      });
    } catch (cause) {
      setCaptureError(
        cause instanceof Error
          ? cause.message
          : 'Photo deferral could not be saved.',
      );
    } finally {
      setIsUploading(false);
    }
  };

  const confirmAndContinue = async () => {
    if (!sessionId || !capturedFrame || capturedFrame.quality !== 'GOOD') {
      return;
    }
    setIsUploading(true);
    setCaptureError(null);
    try {
      const imageData = await blobToDataUrl(capturedFrame.blob);
      await uploadConfirmedPhoto(sessionId, imageData);
      if (
        !mountedRef.current ||
        useSessionStore.getState().sessionId !== sessionId
      ) {
        return;
      }
      retainedPhotoUrlRef.current = capturedFrame.previewUrl;
      replaceStoredPhoto(capturedFrame.previewUrl);
      useSessionStore.setState({
        photoStatus: 'CONFIRMED',
        photoQuality: capturedFrame.quality,
        photoQualityReasons: capturedFrame.reasons,
      });
      navigate('/triage');
    } catch (cause) {
      setCaptureError(
        cause instanceof Error
          ? cause.message
          : 'The confirmed image could not be uploaded.',
      );
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <main className="kiosk-flow-page camera-page">
      <Stepper currentStep={4} />
      <header className="flow-heading">
        <p className="eyebrow">Rash camera</p>
        <h1>Capture an optional rash photo</h1>
        <p>
          Center the affected area in the frame. The image is uploaded only
          after you confirm.
        </p>
      </header>

      <div className="camera-layout">
        <Card className="camera-card" title="Camera preview">
          <div className="camera-frame">
            {capturedFrame ? (
              <img
                alt="Captured image preview"
                src={capturedFrame.previewUrl}
              />
            ) : (
              <video
                aria-label="Live camera preview"
                autoPlay
                muted
                playsInline
                ref={videoRef}
              />
            )}
            {!capturedFrame && (
              <span className="camera-frame__bracket" aria-hidden="true" />
            )}
          </div>
          <p aria-live="polite">
            {capturedFrame
              ? `Photo quality: ${capturedFrame.quality}`
              : cameraReady
                ? 'Camera ready. Frame the area and capture when ready.'
                : 'Waiting for camera permission…'}
          </p>
          {capturedFrame && (
            <Badge
              status={
                capturedFrame.quality === 'GOOD' ? 'Validated' : 'Warning'
              }
            >
              {capturedFrame.quality === 'GOOD'
                ? 'Quality check passed'
                : 'Poor image quality'}
            </Badge>
          )}
          {cameraError && (
            <Banner tone="warning" title="Camera unavailable">
              {cameraError}
            </Banner>
          )}
          {captureError && <Banner tone="warning">{captureError}</Banner>}
          <p className="privacy-note">
            No photo is uploaded or retained until you confirm. Confirmed photos
            are encrypted at rest by the API.
          </p>
          <div className="flow-actions">
            {!capturedFrame ? (
              <Button
                disabled={!cameraReady || Boolean(cameraError) || isUploading}
                onClick={captureFrame}
                size="large"
              >
                Capture photo
              </Button>
            ) : (
              <>
                <Button
                  disabled={isUploading}
                  onClick={retake}
                  variant="secondary"
                >
                  Retake
                </Button>
                {capturedFrame.quality === 'GOOD' ? (
                  <Button
                    disabled={isUploading}
                    onClick={() => void confirmAndContinue()}
                    size="large"
                  >
                    {isUploading ? 'Uploading…' : 'Confirm & continue'}
                  </Button>
                ) : (
                  <Button
                    disabled={isUploading}
                    onClick={() => void continueWithoutPhoto()}
                    size="large"
                  >
                    Continue without photo category
                  </Button>
                )}
              </>
            )}
            <Button
              disabled={isUploading}
              onClick={() => navigate('/intake')}
              variant="secondary"
            >
              Back
            </Button>
          </div>
          {cameraError && !capturedFrame && (
            <Button
              disabled={isUploading}
              onClick={() => void continueWithoutPhoto()}
              size="large"
              variant="secondary"
            >
              Continue without photo category
            </Button>
          )}
        </Card>
        <Card title="Capture guide">
          <ol className="capture-guide">
            <li>Use bright, even lighting.</li>
            <li>Hold still and keep the area in focus.</li>
            <li>Review the preview before confirming.</li>
          </ol>
          <Banner tone="info">
            Image quality checks assess lighting and blur only. They do not
            identify a condition.
          </Banner>
        </Card>
      </div>
    </main>
  );
}

export default RashCameraPage;
