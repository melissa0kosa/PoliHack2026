import { router } from 'expo-router';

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
      onScanReceipt={() => router.push('/scan')}
    />
  );
}
