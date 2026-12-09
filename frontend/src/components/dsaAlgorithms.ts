export type DsaAlgorithm = "bubble" | "selection" | "insertion" | "linear" | "binary";

export interface AlgorithmStep {
  values: number[];
  activeIndices: number[];
  message: string;
  found?: boolean;
}

export const algorithmLabels: Record<DsaAlgorithm, string> = {
  bubble: "Bubble sort",
  selection: "Selection sort",
  insertion: "Insertion sort",
  linear: "Linear search",
  binary: "Binary search",
};

export function buildAlgorithmSteps(
  input: number[],
  algorithm: DsaAlgorithm,
  target?: number,
): AlgorithmStep[] {
  const values = [...input];
  const steps: AlgorithmStep[] = [{
    values: [...values],
    activeIndices: [],
    message: `Starting ${algorithmLabels[algorithm].toLowerCase()} with ${values.length} values.`,
  }];

  if (algorithm === "bubble") {
    for (let end = values.length - 1; end > 0; end--) {
      let swapped = false;
      for (let index = 0; index < end; index++) {
        const left = values[index];
        const right = values[index + 1];
        steps.push({
          values: [...values],
          activeIndices: [index, index + 1],
          message: `Compare ${left} and ${right}.`,
        });
        if (left > right) {
          [values[index], values[index + 1]] = [values[index + 1], values[index]];
          swapped = true;
          steps.push({
            values: [...values],
            activeIndices: [index, index + 1],
            message: `Swap ${left} and ${right} because ${left} is greater than ${right}.`,
          });
        }
      }
      if (!swapped) break;
    }
    steps.push({ values: [...values], activeIndices: [], message: "Finished: the array is sorted in ascending order." });
    return steps;
  }

  if (algorithm === "selection") {
    for (let start = 0; start < values.length - 1; start++) {
      let minimum = start;
      for (let index = start + 1; index < values.length; index++) {
        steps.push({
          values: [...values],
          activeIndices: [minimum, index],
          message: `Compare the current minimum ${values[minimum]} with ${values[index]}.`,
        });
        if (values[index] < values[minimum]) minimum = index;
      }
      if (minimum !== start) {
        [values[start], values[minimum]] = [values[minimum], values[start]];
        steps.push({
          values: [...values],
          activeIndices: [start, minimum],
          message: `Place the smallest remaining value, ${values[start]}, at index ${start}.`,
        });
      }
    }
    steps.push({ values: [...values], activeIndices: [], message: "Finished: the array is sorted in ascending order." });
    return steps;
  }

  if (algorithm === "insertion") {
    for (let index = 1; index < values.length; index++) {
      const current = values[index];
      let insertionIndex = index;
      while (insertionIndex > 0 && values[insertionIndex - 1] > current) {
        steps.push({
          values: [...values],
          activeIndices: [insertionIndex - 1, index],
          message: `Move ${current} left past ${values[insertionIndex - 1]}.`,
        });
        insertionIndex--;
      }
      values.splice(index, 1);
      values.splice(insertionIndex, 0, current);
      steps.push({
        values: [...values],
        activeIndices: [insertionIndex],
        message: `Insert ${current} at index ${insertionIndex}; the prefix is now ordered.`,
      });
    }
    steps.push({ values: [...values], activeIndices: [], message: "Finished: the array is sorted in ascending order." });
    return steps;
  }

  if (algorithm === "linear") {
    if (target === undefined) {
      steps.push({ values: [...values], activeIndices: [], message: "A target value is required for linear search." });
      return steps;
    }
    for (let index = 0; index < values.length; index++) {
      const found = values[index] === target;
      steps.push({
        values: [...values],
        activeIndices: [index],
        message: found
          ? `Found target ${target} at index ${index}.`
          : `Check index ${index}: ${values[index]} is not the target ${target}.`,
        found,
      });
      if (found) return steps;
    }
    steps.push({ values: [...values], activeIndices: [], message: `Target ${target} was not found.`, found: false });
    return steps;
  }

  if (target === undefined) {
    steps.push({ values: [...values], activeIndices: [], message: "A target value is required for binary search." });
    return steps;
  }

  let low = 0;
  let high = values.length - 1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const found = values[middle] === target;
    steps.push({
      values: [...values],
      activeIndices: [middle],
      message: found
        ? `Found target ${target} at index ${middle}.`
        : `Check middle index ${middle}: ${values[middle]} is ${values[middle] < target ? "less" : "greater"} than target ${target}.`,
      found,
    });
    if (found) return steps;
    if (values[middle] < target) low = middle + 1;
    else high = middle - 1;
  }
  steps.push({ values: [...values], activeIndices: [], message: `Target ${target} was not found.`, found: false });
  return steps;
}
