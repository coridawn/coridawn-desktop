"use client";

import * as React from "react";
import { GradientPlanCard, type GradientPlanCardProps } from "@/components/assistant/cards/gradient-plan-card";

export interface TaskProps extends GradientPlanCardProps {}

/**
 * Task / Plan card for Sidekick-grade multi-step execution.
 */
export function Task(props: TaskProps) {
  return <GradientPlanCard {...props} />;
}
