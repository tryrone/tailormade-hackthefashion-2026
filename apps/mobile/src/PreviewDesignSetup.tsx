import { ScreenHeading, TaskSection } from './DesignSystem';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  garmentDesignColours,
  type GarmentDesign,
  type GarmentDesignColour,
  type Order,
} from '@tailormade/core';
import { Button, Choices, Disclosure, Txt, light as c } from './ui';
import { CheckRow, FlowProgress, OutfitRow, OutfitSection } from './OutfitUI';

function ColourChoices({
  label,
  value,
  onChange,
}: {
  label: string;
  value: GarmentDesignColour;
  onChange: (v: GarmentDesignColour) => void;
}) {
  return (
    <View
      style={{
        gap: 12,
        padding: 18,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: c.line,
        backgroundColor: c.surface,
      }}
    >
      <Txt variant="body" style={{ fontWeight: '600' }}>
        {label} · {value}
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(Object.entries(garmentDesignColours) as [GarmentDesignColour, string][]).map(
          ([name, hex]) => (
            <Pressable
              key={name}
              accessibilityRole="radio"
              accessibilityLabel={`${label}: ${name}`}
              accessibilityState={{ checked: name === value, selected: name === value }}
              onPress={() => onChange(name)}
              style={({ pressed }) => ({
                minWidth: 62,
                minHeight: 44,
                alignItems: 'center',
                justifyContent: 'center',
                padding: 10,
                gap: 7,
                flexDirection: 'row',
                backgroundColor: c.surface,
                borderRadius: 24,
                borderWidth: name === value ? 2 : 1,
                borderColor: name === value ? c.ink : c.line,
                opacity: pressed ? 0.65 : 1,
              })}
            >
              <View
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 10,
                  backgroundColor: hex,
                  borderWidth: 1,
                  borderColor: c.muted,
                }}
              />
              <Txt variant="supporting" style={{ textTransform: 'capitalize' }}>
                {name}
                {name === value ? ' ✓' : ''}
              </Txt>
            </Pressable>
          ),
        )}
      </View>
    </View>
  );
}
export function PreviewDesignSetup({
  order,
  reference,
  design,
  setDesign,
  studioReview,
  onStudioReview,
  supported,
  onSupported,
  consent,
  onConsent,
  processor,
  disclosure,
  local,
  summary,
  revision,
  onSubmit,
  onStepChange,
  automatic = false,
}: {
  onStepChange?: (step: number) => void;
  automatic?: boolean;
  order: Order;
  reference: React.ReactNode;
  design: GarmentDesign;
  setDesign: React.Dispatch<React.SetStateAction<GarmentDesign>>;
  studioReview: boolean;
  onStudioReview: (v: boolean) => void;
  supported: boolean;
  onSupported: (v: boolean) => void;
  consent: boolean;
  onConsent: (v: boolean) => void;
  processor: string;
  disclosure: string;
  local: boolean;
  summary: string;
  revision: boolean;
  onSubmit: () => Promise<unknown>;
}) {
  const [step, setStep] = useState(0);
  function goToStep(next: number) {
    setStep(next);
    onStepChange?.(next);
  }
  const [part, setPart] = useState<'top' | 'bottom'>('top');
  const template = local && !studioReview;
  return (
    <View style={{ gap: 16 }}>
      <ScreenHeading
        title={step === 0 ? 'Let’s picture the possibilities' : 'A thoughtful final check'}
        subtitle={
          step === 0
            ? 'Confirm the design before preparing your preview.'
            : 'Review the interpretation and processing choices.'
        }
        eyebrow={`OUTFIT PREVIEW / ${step + 1} OF 2`}
      />
      <FlowProgress step={step} labels={['Design', 'Review & consent']} />
      {step === 0 ? (
        <>
          <View
            style={{
              backgroundColor: c.surface,
              borderWidth: 1,
              borderColor: c.line,
              borderRadius: 22,
              padding: 14,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 16,
            }}
          >
            <View
              style={{
                width: 100,
                height: 140,
                borderRadius: 16,
                overflow: 'hidden',
                backgroundColor: c.soft,
              }}
            >
              {reference}
            </View>
            <View style={{ flex: 1, gap: 8 }}>
              <Txt
                variant="caption"
                muted
                style={{ fontSize: 9, lineHeight: 14, letterSpacing: 1 }}
              >
                YOUR REFERENCE
              </Txt>
              <Txt variant="section" style={{ fontSize: 17, lineHeight: 23, fontWeight: '700' }}>
                {order.title}
              </Txt>
              <Txt variant="caption" muted>
                Design details below guide the illustration.
              </Txt>
            </View>
          </View>
          <Txt variant="body" muted>
            Confirm the details that match your photo. This prepares an illustrative preview, not an
            automatic reconstruction.
          </Txt>
          {template ? (
            <>
              {design.top && design.bottom && (
                <TaskSection>
                  <Choices
                    label="Garment part"
                    options={['Top', 'Trousers']}
                    value={part === 'top' ? 'Top' : 'Trousers'}
                    onChange={(value) => setPart(value === 'Top' ? 'top' : 'bottom')}
                  />
                </TaskSection>
              )}
              {design.dress && (
                <>
                  <Txt style={{ fontWeight: '600' }}>
                    Sleeveless A-line dress · plain back · no print or embellishments
                  </Txt>
                  <ColourChoices
                    label="Dress colour"
                    value={design.dress.colour}
                    onChange={(colour) =>
                      setDesign((d) => ({ ...d, dress: { ...d.dress!, colour } }))
                    }
                  />
                  <TaskSection>
                    <Choices
                      label="Dress neckline"
                      value={design.dress.neckline}
                      options={['round', 'v'] as const}
                      onChange={(neckline) =>
                        setDesign((d) => ({ ...d, dress: { ...d.dress!, neckline } }))
                      }
                    />
                  </TaskSection>
                  <TaskSection>
                    <Choices
                      label="Dress length"
                      value={design.dress.length}
                      options={['knee', 'midi'] as const}
                      onChange={(length) =>
                        setDesign((d) => ({ ...d, dress: { ...d.dress!, length } }))
                      }
                    />
                  </TaskSection>
                </>
              )}
              {design.top && (!design.bottom || part === 'top') && (
                <>
                  <Txt style={{ fontWeight: '600' }}>
                    Short-sleeve polo · fold-down collar · plain back
                  </Txt>
                  <ColourChoices
                    label="Polo colour"
                    value={design.top.colour}
                    onChange={(colour) => setDesign((d) => ({ ...d, top: { ...d.top!, colour } }))}
                  />
                  <TaskSection>
                    <Choices
                      label="Polo buttons"
                      value={String(design.top.buttons)}
                      options={['2', '3']}
                      onChange={(buttons) =>
                        setDesign((d) => ({
                          ...d,
                          top: { ...d.top!, buttons: buttons === '2' ? 2 : 3 },
                        }))
                      }
                    />
                  </TaskSection>
                  {design.bottom && (
                    <Txt muted variant="supporting">
                      Trousers · {design.bottom.colour} · {design.bottom.leg}
                    </Txt>
                  )}
                </>
              )}
              {design.bottom && (!design.top || part === 'bottom') && (
                <>
                  <Txt style={{ fontWeight: '600' }}>Solid trousers · plain back</Txt>
                  <ColourChoices
                    label="Trouser colour"
                    value={design.bottom.colour}
                    onChange={(colour) =>
                      setDesign((d) => ({ ...d, bottom: { ...d.bottom!, colour } }))
                    }
                  />
                  <TaskSection>
                    <Choices
                      label="Trouser leg"
                      value={design.bottom.leg}
                      options={['straight', 'tapered'] as const}
                      onChange={(leg) =>
                        setDesign((d) => ({ ...d, bottom: { ...d.bottom!, leg } }))
                      }
                    />
                  </TaskSection>
                  {design.top && (
                    <Txt muted variant="supporting">
                      Top · {design.top.colour} polo · {design.top.buttons} buttons
                    </Txt>
                  )}
                </>
              )}
            </>
          ) : (
            <Txt>Studio will interpret your reference. No supported template is assumed.</Txt>
          )}
          {local && !automatic && (
            <OutfitRow
              title={studioReview ? 'Use supported design details' : 'My design is different'}
              description={
                studioReview
                  ? 'Return to the available template choices'
                  : 'Ask Studio to review your reference instead'
              }
              onPress={() => onStudioReview(!studioReview)}
            />
          )}
          {automatic && (
            <Button
              secondary
              title="Continue without preview"
              onPress={() => {
                // The order remains valid even when its reference is unsupported.
                onStudioReview(true);
              }}
            />
          )}
          <Txt muted variant="supporting">
            Uses this order’s {order.fit} fit and saved{' '}
            {order.customer_context?.body_form || 'body'} measurements. Your profile changes do not
            change this request.
          </Txt>
          <Button title="Continue" onPress={() => goToStep(1)} />
        </>
      ) : (
        <>
          <OutfitSection
            title="Your preview design"
            edit="Edit preview design"
            onEdit={() => goToStep(0)}
          >
            <Txt>{summary}</Txt>
            <Txt muted variant="supporting">
              Hidden construction and fabric behavior are illustrative. Final details are confirmed
              with your tailor. People, accessories and backgrounds are excluded.
            </Txt>
          </OutfitSection>
          {template && (
            <CheckRow
              label="My reference matches these supported design details"
              description="Including the plain back and assumed medium-weight fabric; pockets, logos and prints are not reproduced."
              checked={supported}
              onChange={onSupported}
            />
          )}
          <Txt variant="supporting">
            Prepared privately by {processor}, using your reference and saved order measurements.
          </Txt>
          <Disclosure title="How your preview is prepared">
            <Txt variant="supporting">{disclosure}</Txt>
          </Disclosure>
          <TaskSection title="Your processing choice">
            <CheckRow
              label="I approve this interpretation and reference processing"
              description="I agree to the design summary and private processing of my reference and saved measurements."
              checked={consent}
              onChange={onConsent}
            />
          </TaskSection>
          <Button
            title={revision ? 'Generate revised preview' : 'Generate my preview'}
            disabled={!consent || (template && !supported)}
            onPress={async () => {
              if (consent && (!template || supported)) await onSubmit();
            }}
          />
          <Button secondary icon="back" title="Back to design" onPress={() => goToStep(0)} />
        </>
      )}
    </View>
  );
}
