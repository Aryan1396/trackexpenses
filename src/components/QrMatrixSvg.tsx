import React from 'react';
import QRCode from 'react-native-qrcode-svg';

interface QrMatrixSvgProps {
  value: string;
  size?: number;
  fgColor?: string;
  bgColor?: string;
}

/**
 * Standards-compliant scannable QR code rendered locally via react-native-qrcode-svg.
 */
export function QrMatrixSvg({
  value,
  size = 140,
  fgColor = '#181411',
  bgColor = '#FFFFFF',
}: QrMatrixSvgProps) {
  return (
    <QRCode
      value={value || 'tracker://u/unassigned'}
      size={size}
      color={fgColor}
      backgroundColor={bgColor}
      quietZone={12}
    />
  );
}
