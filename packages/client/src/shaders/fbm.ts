import { Fn, sin } from 'three/tsl';

export const fbm1D = Fn(({ x }: any) => {
  const s1 = sin(x.mul(1.0));
  const s2 = sin(x.mul(2.0)).mul(0.5);
  const s3 = sin(x.mul(4.0)).mul(0.25);
  return s1.add(s2).add(s3).mul(0.5).add(0.5);
}).setLayout({
  name: 'fbm1D',
  type: 'float',
  inputs: [{ name: 'x', type: 'float' }]
});

export const fbmTime = Fn(({ t }: any) => {
  return fbm1D({ x: t });
}).setLayout({
  name: 'fbmTime',
  type: 'float',
  inputs: [{ name: 't', type: 'float' }]
});
