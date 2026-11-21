import { ImageResponse } from 'next/og';

export const size = {
  width: 512,
  height: 512,
};

export const contentType = 'image/png';

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
          gap: 34,
          paddingBottom: 132,
          backgroundColor: '#F7F6F2',
        }}
      >
        <div
          style={{
            width: 60,
            height: 122,
            borderRadius: 22,
            backgroundColor: '#18181B',
          }}
        />
        <div
          style={{
            width: 60,
            height: 184,
            borderRadius: 22,
            backgroundColor: '#18181B',
          }}
        />
        <div
          style={{
            width: 60,
            height: 248,
            borderRadius: 22,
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