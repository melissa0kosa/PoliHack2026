import { router } from 'expo-router';
import { Alert } from 'react-native';

import { FridgeList } from '@/components/fridge-list';

/** Fridge inventory sorted by expiry (issue #7). */
export default function FridgeScreen() {
  return (
    <FridgeList
      onOpenItem={(target) =>
        router.push(
          'id' in target
            ? { pathname: '/item/[id]', params: { id: target.id } }
            : { pathname: '/item/[id]', params: { id: 'new', leftover: target.leftover ? '1' : '0' } },
        )
      }
      onScanReceipt={() =>
        // Replaced by the scan screen in issue #5.
        Alert.alert('Coming soon', 'Receipt scanning is not ready yet. Add products manually for now.')
      }
    />
  );
}
