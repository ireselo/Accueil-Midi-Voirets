import React, { useMemo } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import QRCode from 'qrcode';

interface QrCodeMatrixProps {
  value: string;
  size?: number;
  darkColor?: string;
  lightColor?: string;
}

/**
 * Génère et affiche un véritable code QR scannable (norme ISO/IEC 18004).
 * - Sur Web : SVG net encodé en data URI (zéro dépendance native).
 * - Sur iOS/Android natif : matrice de vues React Native.
 */
export const QrCodeMatrix: React.FC<QrCodeMatrixProps> = ({
  value,
  size = 168,
  darkColor = '#0F172A',
  lightColor = '#FFFFFF',
}) => {
  const qrData = useMemo(() => {
    const qr = QRCode.create(value || 'AMV', { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const quietZone = 2;
    const totalModules = count + quietZone * 2;
    const matrix: boolean[][] = [];

    for (let r = 0; r < count; r++) {
      const row: boolean[] = [];
      for (let c = 0; c < count; c++) {
        row.push(Boolean(qr.modules.get(r, c)));
      }
      matrix.push(row);
    }

    const rects: string[] = [];
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (matrix[r][c]) {
          rects.push(
            `<rect x="${c + quietZone}" y="${r + quietZone}" width="1" height="1" fill="${darkColor}"/>`
          );
        }
      }
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalModules} ${totalModules}" shape-rendering="crispEdges"><rect width="${totalModules}" height="${totalModules}" fill="${lightColor}"/>${rects.join('')}</svg>`;
    const svgDataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

    return { count, totalModules, quietZone, matrix, svgDataUri };
  }, [value, darkColor, lightColor]);

  if (Platform.OS === 'web') {
    return (
      <View
        style={[
          styles.frame,
          { width: size, height: size, backgroundColor: lightColor },
        ]}
      >
        <Image
          source={{ uri: qrData.svgDataUri }}
          style={{ width: size, height: size }}
          accessibilityLabel={`Code QR ${value}`}
        />
      </View>
    );
  }

  const moduleSize = Math.floor(size / qrData.totalModules);
  const actualSize = moduleSize * qrData.totalModules;
  const padding = moduleSize * qrData.quietZone;

  return (
    <View
      style={[
        styles.frame,
        {
          width: actualSize,
          height: actualSize,
          padding,
          backgroundColor: lightColor,
        },
      ]}
    >
      {qrData.matrix.map((row, rIdx) => (
        <View key={rIdx} style={{ flexDirection: 'row' }}>
          {row.map((dark, cIdx) => (
            <View
              key={cIdx}
              style={{
                width: moduleSize,
                height: moduleSize,
                backgroundColor: dark ? darkColor : lightColor,
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  frame: {
    borderRadius: 10,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
