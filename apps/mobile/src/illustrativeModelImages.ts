import type { ImageSourcePropType } from 'react-native';
import type { ApproximateModelForm, ApproximateModelShape } from '@tailormade/core';
export const modelImages: Record<
  ApproximateModelForm,
  Partial<Record<ApproximateModelShape, ImageSourcePropType>>
> = {
  feminine: {
    standard: require('../assets/models/feminine-standard.png'),
    'fuller-bust': require('../assets/models/feminine-fuller-bust.png'),
    'fuller-hips': require('../assets/models/feminine-fuller-hips.png'),
    'fuller-hips-and-seat': require('../assets/models/feminine-fuller-hips-and-seat.png'),
    curvier: require('../assets/models/feminine-curvier.png'),
  },
  masculine: {
    standard: require('../assets/models/masculine-standard.png'),
    'broader-shoulders': require('../assets/models/masculine-broader-shoulders.png'),
    'fuller-torso': require('../assets/models/masculine-fuller-torso.png'),
  },
};
