/**
 * ==========================================================================================
 * HARIESHWAR AI - TITANIUM PAYMENT INTEGRATION (Razorpay / UPI)
 * ==========================================================================================
 * * INSTRUCTIONS FOR USE:
 * 1. Open your `index.html` file.
 * 2. Add the Razorpay SDK inside your <head> or at the end of your <body>:
 * <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
 * 3. Add this script AFTER your `fixes.js`:
 * <script src="payment_integration.js"></script>
 * ==========================================================================================
 */

document.addEventListener('DOMContentLoaded', () => {
    // 1. Create and inject the Upgrade Button into the UI (e.g., in the sidebar)
    const sidebar = document.querySelector('.sidebar') || document.body;
    
    const upgradeContainer = document.createElement('div');
    upgradeContainer.className = 'premium-upgrade-container';
    upgradeContainer.innerHTML = `
        <div style="margin: 20px; padding: 15px; background: linear-gradient(135deg, rgba(9,132,227,0.1), rgba(0,206,201,0.1)); border: 1px solid var(--primary-color); border-radius: 12px; text-align: center;">
            <h3 style="color: var(--text-color); margin-bottom: 8px; font-size: 1.1rem;"><i class="fas fa-crown" style="color: #f1c40f;"></i> Titanium Pro</h3>
            <p style="color: var(--text-secondary); font-size: 0.85rem; margin-bottom: 12px;">Unlock infinite memory & priority models.</p>
            <button id="razorpayCheckoutBtn" style="background: var(--primary-gradient); color: #fff; border: none; padding: 10px 20px; border-radius: 8px; font-weight: 600; cursor: pointer; width: 100%; transition: all 0.3s ease;">
                Upgrade Now - ₹499
            </button>
        </div>
    `;
    
    // Append to the bottom of the sidebar
    sidebar.appendChild(upgradeContainer);

    // 2. Handle Payment Click
    document.getElementById('razorpayCheckoutBtn').addEventListener('click', async () => {
        // Check if user is logged in (using your fixes.js logic)
        const currentUser = window._currentUser || (typeof appState !== 'undefined' ? appState.currentUser : null);
        
        if (!currentUser) {
            alert("Please sign in to upgrade to Titanium Pro.");
            return;
        }

        // Ideally, you should call your Firebase Cloud Function here to generate an Order ID.
        // For demonstration without a backend, we use standard checkout. 
        // DO NOT put live secret keys in the frontend! Use Test keys.

        const options = {
            "key": "rzp_test_YOUR_KEY_ID", // TODO: Replace with your actual Razorpay Test Key
            "amount": "49900", // Amount is in currency subunits. Default currency is INR. Hence, 49900 refers to 499 INR.
            "currency": "INR",
            "name": "Harieshwar AI Titanium",
            "description": "Titanium Pro Lifetime Access",
            "image": "icon.png", // Uses your uploaded icon
            "handler": async function (response) {
                // Payment Success Callback
                console.log("Payment Successful!", response.razorpay_payment_id);
                
                // 3. Update the user's document in Firestore to reflect the Premium plan
                try {
                    if (window._fsDoc && window._fsSetDoc && window.db) {
                        const userRef = window._fsDoc(window.db, "users", currentUser.uid);
                        await window._fsSetDoc(userRef, {
                            plan: "premium",
                            paymentId: response.razorpay_payment_id,
                            upgradeDate: new Date().toISOString()
                        }, { merge: true });
                        
                        alert("Payment Successful! Welcome to Titanium Pro.");
                        document.getElementById('razorpayCheckoutBtn').innerHTML = '<i class="fas fa-check"></i> Pro Active';
                        document.getElementById('razorpayCheckoutBtn').disabled = true;
                    }
                } catch (error) {
                    console.error("Failed to update Firestore record:", error);
                    alert("Payment succeeded, but we couldn't update your profile. Please contact support.");
                }
            },
            "prefill": {
                "name": currentUser.displayName || "Titanium User",
                "email": currentUser.email || "user@example.com",
                "contact": "9121166397" // Prefilled from your prompt request
            },
            "notes": {
                "uid": currentUser.uid // Track which user made the payment
            },
            "theme": {
                "color": "#00cec9" // Matches your CSS primary-color
            }
        };

        if (typeof Razorpay === 'undefined') {
            alert("Payment gateway failed to load. Please check your internet connection.");
            return;
        }

        const rzp1 = new Razorpay(options);
        
        rzp1.on('payment.failed', function (response){
            console.error("Payment Failed:", response.error.description);
            alert("Payment failed: " + response.error.description);
        });

        rzp1.open();
    });
});