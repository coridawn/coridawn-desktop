---
id: items-and-stock
title: Items, Stock & HSN/GST Rates
route: /items
actionLabel: Open Items
relatedRoutes:
  - /items
  - /items/new
  - /stock
keywords:
  - add item
  - new item
  - create product
  - service item
  - hsn
  - sac
  - unit
  - godown
  - stock
  - low stock
  - reorder
---

# Adding Items & Managing Stock

Use **Items** (`/items`) to manage every product and service you buy or sell, including HSN/SAC codes, GST tax slabs, units of measure, and opening stock.

## How to Add a New Item

1. Click **Items** in the left sidebar (or press **Ctrl + K** and type **Items**).
2. Click the **New item** button in the top-right header (this opens the new item workspace at **New item** `/items/new`).
3. On the **Overview** tab, enter the item **Name**, pick **Unit of Measure**, **Sale price**, **Purchase price**, search or pick the **HSN / SAC** code and **GST rate** (`0%`, `5%`, `12%`, `18%`, or `28%`), then save the item.

## Units, Godowns & Stock Groups

- On the **Items** screen (`/items`), click **Units, godowns and groups** to create units (such as `Nos`, `Kg`, `Box`, `Hrs`), warehouse godowns, or stock categories.
- Switch tabs (`All items`, `Low stock`, `Out of stock`, `Services`, `Inactive`) or use inline filter tokens in the search bar (for example `price:>1000` or `qty:<5`).
- To bulk-update tax slabs across existing items, select checkboxes on the grid and click **Set HSN & GST** in the bulk action bar.

## Checking Stock Levels & Low Stock Alerts

Open **Stock** (`/stock`) in the sidebar to inspect live warehouse quantities, reorder levels, and closing stock valuation.
