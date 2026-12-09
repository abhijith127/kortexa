import { DrawerSlider, HeaderChip } from "../layout/HeaderChip";

const models = ["AUTO", "kortexa-fast", "kortexa-coder", "kortexa-vision", "kortexa-audio", "kortexa-image"] as const;
type Model = typeof models[number];

export function ModelSelector({ value, activeAlias, onChange }: { value: Model; activeAlias: string; onChange: (model: Model) => void }) {
  const label = value === "AUTO" ? activeAlias === "AUTO" ? "kortexa-fast" : activeAlias : value;
  return <HeaderChip label="Model" value={label} width={490} className="model-selector-popover">
    {close => <DrawerSlider label="Model routing" value={value} options={models.map(value => ({ value, label: value }))}
      onCommit={model => { onChange(model); close(); }} />}
  </HeaderChip>;
}
