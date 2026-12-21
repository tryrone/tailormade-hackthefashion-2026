import React from 'react';
import { Gate } from '../../src/Gate';
import { MakerWorkroom } from '../../src/MakerScreens';
import { CustomerHome } from '../../src/CustomerHome';
import { useApp } from '../../src/state';

export default function Home() {
  const { data, demo } = useApp();
  return (
    <Gate>
      {data &&
        (data.role === 'tailor' ? <MakerWorkroom /> : <CustomerHome data={data} demo={demo} />)}
    </Gate>
  );
}
