"use client";

import * as Phosphor from "@phosphor-icons/react";
import type { ComponentProps } from "react";

export function SparkleIcon(
  props: ComponentProps<typeof Phosphor.BuildingApartmentIcon>,
) {
  return <Phosphor.SparkleIcon weight="fill" {...props} />;
}

export function RocketLaunchIcon(
  props: ComponentProps<typeof Phosphor.RocketLaunchIcon>,
) {
  return <Phosphor.RocketLaunchIcon weight="fill" {...props} />;
}
