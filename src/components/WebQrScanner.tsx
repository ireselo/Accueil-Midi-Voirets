import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import jsQR from 'jsqr';
import { stitchTheme } from '../theme/stitchTheme';

interface WebQrScannerProps {
  onScan: (code: string) => void;
  onClose: () => void;
}

/**
 * Scanner de code QR via la caméra du navigateur (Safari iOS, Chrome Android, Desktop).
 * Utilise MediaDevices + Canvas + jsQR (fonctionne en HTTPS sur la PWA).
 */
export const WebQrScanner: React.FC<WebQrScannerProps> = ({ onScan, onClose }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onScanRef = useRef(onScan);
  const lastScannedRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'error'>('starting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFlashCode, setLastFlashCode] = useState<string | null>(null);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    if (Platform.OS !== 'web') {
      setCameraState('error');
      setErrorMsg(
        'Le scanner caméra intégré est optimisé pour la version Web/PWA. Saisissez le code QR manuellement ci-dessous.'
      );
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId: number | null = null;
    let lastDecodeAt = 0;

    async function startCamera() {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setCameraState('error');
        setErrorMsg(
          'Caméra indisponible dans ce navigateur (connexion HTTPS requise). Utilisez la saisie manuelle ci-dessous.'
        );
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 720 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          video.setAttribute('playsinline', 'true');
          await video.play();
          setCameraState('active');

          const tick = (now: number) => {
            if (cancelled) return;
            if (
              now - lastDecodeAt >= 150 &&
              video.readyState === video.HAVE_ENOUGH_DATA &&
              video.videoWidth > 0 &&
              video.videoHeight > 0
            ) {
              lastDecodeAt = now;
              const canvas = canvasRef.current;
              if (canvas) {
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                  const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
                    inversionAttempts: 'dontInvert',
                  });

                  if (decoded?.data) {
                    const token = decoded.data.trim();
                    const prev = lastScannedRef.current;
                    // Évite de valider 10 fois le même code en 2.5 secondes
                    if (token && (token !== prev.code || Date.now() - prev.at > 2500)) {
                      lastScannedRef.current = { code: token, at: Date.now() };
                      setLastFlashCode(token);
                      onScanRef.current(token);
                    }
                  }
                }
              }
            }
            rafId = requestAnimationFrame(tick);
          };

          rafId = requestAnimationFrame(tick);
        }
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Accès à la caméra refusé. Autorisez la caméra dans les réglages du navigateur ou saisissez le code ci-dessous.'
            : 'Impossible d’activer la caméra sur cet appareil. Utilisez la saisie manuelle ci-dessous.';
        setCameraState('error');
        setErrorMsg(msg);
      }
    }

    startCamera();

    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  if (Platform.OS !== 'web') {
    return (
      <View style={styles.container}>
        <Text style={styles.errorText}>{errorMsg}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.headerTitle}>
          📷 Scanner caméra {cameraState === 'active' ? '• Actif' : ''}
        </Text>
        <Pressable onPress={onClose} style={styles.closeBtn}>
          <Text style={styles.closeBtnText}>Fermer caméra</Text>
        </Pressable>
      </View>

      {cameraState === 'error' ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{errorMsg}</Text>
        </View>
      ) : (
        <View style={styles.videoWrapper}>
          {/* Éléments HTML natifs montés uniquement sur Platform.OS === 'web' */}
          <video
            ref={videoRef}
            muted
            playsInline
            style={{
              width: '100%',
              height: 240,
              objectFit: 'cover',
              display: 'block',
              borderRadius: 12,
              backgroundColor: '#0F172A',
            }}
          />
          <canvas ref={canvasRef} style={{ display: 'none' }} />

          {/* Cadre de visée */}
          <View pointerEvents="none" style={styles.reticleOverlay}>
            <View style={styles.reticleBox} />
          </View>

          {cameraState === 'starting' && (
            <View style={styles.loadingOverlay}>
              <Text style={styles.loadingText}>Activation de la caméra...</Text>
            </View>
          )}
        </View>
      )}

      <Text style={styles.hintText}>
        {lastFlashCode
          ? `Dernier code lu : ${lastFlashCode}`
          : 'Placez le code QR du convive dans le cadre vert pour valider sa présence automatiquement.'}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginTop: 10,
    padding: 12,
    borderRadius: stitchTheme.radius.md,
    backgroundColor: stitchTheme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: stitchTheme.colors.primaryDark,
  },
  closeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: stitchTheme.radius.pill,
    backgroundColor: stitchTheme.colors.surface,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  closeBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: stitchTheme.colors.textSecondary,
  },
  videoWrapper: {
    position: 'relative',
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    height: 240,
  },
  reticleOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reticleBox: {
    width: 155,
    height: 155,
    borderWidth: 3,
    borderColor: '#22C55E',
    borderRadius: 16,
    backgroundColor: 'transparent',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  errorBox: {
    backgroundColor: stitchTheme.colors.warningLight,
    padding: 10,
    borderRadius: stitchTheme.radius.sm,
  },
  errorText: {
    fontSize: 12,
    color: stitchTheme.colors.warning,
    fontWeight: '600',
    lineHeight: 17,
  },
  hintText: {
    fontSize: 11,
    color: stitchTheme.colors.textMuted,
    textAlign: 'center',
  },
});
