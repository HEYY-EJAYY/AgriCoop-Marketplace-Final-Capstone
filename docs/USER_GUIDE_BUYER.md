# AgriCoop buyer guide

For buyers of cooperative produce. Site: https://agricoop-marketplace-final-capstone.vercel.app

Screenshots come from the local test system (test data; personal details blurred).

## 1. Sign up and get verified
1. Open the site → **Sign in** → **Create account**, choose **Buyer**. Use a password of at least
   8 characters with a letter and a number. Confirm the email Supabase sends you.
2. On first sign-in, read the Privacy Notice, tick the box and choose **Agree and continue**.
3. Upload your ID under **Profile → Verification**. A cooperative officer approves it; until then
   you can browse but not order.

![Sign in](guides/images/public-sign-in.png)

## 2. Find produce
**Marketplace** lists approved listings with price, unit, minimum order and pickup/delivery.
Open a product for photos, the seller and cooperative, and stock.

![Marketplace](guides/images/public-marketplace.png)
![Product](guides/images/public-product.png)

## 3. Order
1. **Add to basket**, then open the basket → **Checkout**. One order is created per seller.
2. For each seller choose **Pickup** (the cooperative's address and hours are shown) or
   **Delivery** (20 kg minimum; fill in the delivery address).
3. Choose how to pay:
   - **Cash on Pickup / Cash on Delivery**: pay when you collect or receive it.
   - **Online Payment**: scan the cooperative's QR, then upload your receipt before placing the order.
   - **Pay Online (instant)** (when the cooperative switches it on): you go to PayMongo's secure page
     and scan a QR Ph code with GCash, Maya, GoTyme or your bank app. The order is confirmed
     automatically. If you leave before paying, open the order and tap **Pay now**.
4. **Place order**.

![Checkout](guides/images/buyer-checkout.png)

## 4. Follow your orders
**My Orders** shows every order and its status (Submitted → Confirmed → Ready → Completed). Each
order page shows who is involved, the items, how payment works, and a timeline.
**Message about this order** opens a chat with the seller.

![My orders](guides/images/buyer-my-orders.png)
![Order detail](guides/images/buyer-order-detail.png)

## 5. Quotations for larger quantities
On a product, **Request quotation** with the quantity you need. The seller replies with a price on
your **Dashboard**; accept it and choose **Place order at quoted price**. The quotation then shows
**Ordered (#N)** with a link to the order.

![Quotations](guides/images/buyer-dashboard-quotations.png)

## 6. Messages, notifications, help
New messages and status changes appear without reloading (bell icon and **Messages**).
**Support** opens a ticket with the cooperative.

![Messages](guides/images/buyer-messages.png)

The site works on phones; the bottom bar has Home, Browse, Cart, Orders and Account.

![Mobile](guides/images/buyer-mobile-marketplace.png)

## Live updates

Pages update on their own: new orders, status changes, payments, messages and the notification count appear within a few seconds without reloading. The small indicator next to the bell shows **Live** (green) when this is working. **Reconnecting…** (amber) means the connection dropped (for example on weak mobile data); the page then refreshes itself every 30 seconds until it is back. **Offline** (red) means your device has no internet.

