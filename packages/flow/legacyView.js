// Derive display values without persisting defaults or injecting arbitrary host styles.
export function legacySize(n) {
  function dimension(key) {
    const value = n.style?.[key];
    return n[key] ?? (typeof value === 'string' ? parseFloat(value) : value) ?? n.measured?.[key];
  }
  return { width: dimension('width'), height: dimension('height'), opacity: n.style?.opacity };
}

export function legacyAppearance(style = {}) {
  const match = style?.border?.match(/^(\S+) (\S+) (.+)$/);
  const borderColor = style?.borderColor ?? match?.[3];
  const borderStyle = style?.borderStyle ?? (style?.border === 'none' ? 'none' : match?.[2]);
  const borderWidth = style?.borderWidth ?? match?.[1];
  const fill = style?.backgroundColor ?? style?.background;
  const text = {
    color: style?.color,
    fontSize: style?.fontSize,
    fontWeight: style?.fontWeight,
    textAlign: style?.textAlign,
  };
  const outline = {
    stroke: borderStyle === 'none' ? 'none' : borderColor,
    strokeWidth: borderWidth,
    strokeDasharray:
      borderStyle === 'dashed' ? '6 4' : borderStyle === 'dotted' ? '1 4' : undefined,
    fill,
  };
  return {
    outline,
    text,
    group: {
      backgroundColor: fill,
      borderColor,
      borderStyle,
      borderWidth,
      borderRadius: style?.borderRadius,
    },
  };
}

export function legacyConnection(e) {
  const routed = e.data?.points?.length || e.data?.route;
  return {
    type: routed ? 'connector' : (e.type ?? 'default'),
    sourceHandle: e.sourceHandle ?? 'top',
    targetHandle: e.targetHandle ?? 'top',
    animated: e.animated === true,
    hidden: e.hidden === true,
    zIndex: e.zIndex,
    markerStart: e.markerStart ?? (e.data?.arrowStart ? { type: 'arrowclosed' } : undefined),
    markerEnd:
      e.markerEnd ??
      (e.data?.arrow || (routed && e.data?.arrow !== false) ? { type: 'arrowclosed' } : undefined),
    style: {
      stroke: e.data?.color,
      strokeDasharray: e.data?.dotted ? '1 5' : e.data?.dashed ? '6 4' : undefined,
      ...e.style,
    },
    labelStyle: e.labelStyle,
    labelBgStyle: e.labelBgStyle,
    labelShowBg: e.labelShowBg,
    labelBgPadding: e.labelBgPadding,
    labelBgBorderRadius: e.labelBgBorderRadius,
    selectable: e.selectable,
    deletable: e.deletable,
  };
}
