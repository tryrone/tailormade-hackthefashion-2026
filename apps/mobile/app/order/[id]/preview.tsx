import React, { useCallback, useState } from 'react';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Gate } from '../../../src/Gate';
import { Page, Notice } from '../../../src/ui';
import { OutfitHeader } from '../../../src/OutfitUI';
import { ReferencePreviewPanel } from '../../../src/ReferencePreviewPanel';
import { useApp } from '../../../src/state';

export default function LegacyPreview() {
  return (
    <Gate>
      <LegacyPreviewContent />
    </Gate>
  );
}

function LegacyPreviewContent() {
  const { id, history, preview_id } = useLocalSearchParams<{
    id: string;
    history?: string;
    preview_id?: string;
  }>();
  const { data, demo, loadOrder, releaseOrder } = useApp();
  const [resolved, setResolved] = useState('');
  const [failed, setFailed] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setFailed(false);
      void loadOrder(id).then(
        () => {
          if (active) setResolved(id);
        },
        () => {
          if (active) setFailed(true);
        },
      );
      return () => {
        active = false;
        releaseOrder(id);
      };
    }, [id, demo]),
  );
  const order = data?.orders.find((item) => item.id === id && item.customer_id === data.profile.id);
  const archive = Boolean(preview_id || history === 'true');
  if (!archive && (order || resolved === id)) {
    return order?.request_finalized_at && order.request_reference_id && !demo ? (
      <Redirect href={{ pathname: '/order/[id]/picture', params: { id } }} />
    ) : (
      <Redirect href={{ pathname: '/order/[id]', params: { id } }} />
    );
  }
  return (
    <Page editorial>
      <OutfitHeader
        title=""
        backLabel="Back to request"
        onBack={() => router.dismissTo(`/order/${id}`)}
      />
      {order && archive && !demo ? (
        <ReferencePreviewPanel
          key={`${data?.profile.id}:${id}:${preview_id ?? ''}`}
          orderId={id}
          previewId={preview_id}
        />
      ) : (
        <Notice error={failed || resolved === id}>
          {failed || resolved === id
            ? 'This saved preview is unavailable.'
            : 'Opening saved preview…'}
        </Notice>
      )}
    </Page>
  );
}
