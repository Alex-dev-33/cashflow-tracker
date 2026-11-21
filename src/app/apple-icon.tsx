import { ImageResponse } from 'next/og';

export const size = {
  width: 180,
  height: 180,
};

export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
          gap: 12,
          paddingBottom: 46,
          backgroundColor: '#F7F6F2',
        }}
      >
        <div
          style={{
            width: 22,
            height: 44,
            borderRadius: 8,
            backgroundColor: '#18181B',
          }}
        />
        <div
          style={{
            width: 22,
            height: 66,
            borderRadius: 8,
            backgroundColor: '#18181B',
          }}
        />
        <div
          style={{
            width: 22,
            height: 88,
            borderRadius: 8,
            backgroundColor: '#2E6F40',
          }}
        />
      </div>
    ),
    {
      ...size,
    }
  );
}