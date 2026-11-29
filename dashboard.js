// Includes:
// 1. Authentication and business protection
// 2. Dashboard statistics
// 3. Recent reviews
// 4. Review platform filtering
// 5. Customer management
// 6. Feedback requests
// 7. QR code generation
// 8. Facebook Page connection
// 9. Facebook review synchronization

// 1. GLOBAL VARIABLES

// Cache Facebook synchronization requests per business
const fbReviewsCache = new Map();


// 2. DASHBOARD INITIALIZATION

document.addEventListener('DOMContentLoaded', async () => {

    // Mobile menu
    const mobileBtn = document.getElementById('mobileMenuBtn');

    if (mobileBtn) {
        mobileBtn.addEventListener('click', () => {
            document.getElementById('sidebar')?.classList.toggle('open');
        });
    }

    try {

        // Check Supabase client
        if (!window.reviewBoostClient) {
            throw new Error("Supabase client has not been initialized.");
        }

        // Authenticate user
        const {
            data: { session },
            error: sessionError
        } = await window.reviewBoostClient.auth.getSession();

        if (sessionError || !session) {
            window.location.href = 'index.html';
            return;
        }

        const userId = session.user.id;

        // Retrieve user's business
        const business = await fetchUserBusiness(userId);

        if (!business) {
            alert("Unable to load your business account.");
            return;
        }

        const businessId = business.business_id;

        // Display business name
        const nameHeading = document.getElementById('business-name-display');

        if (nameHeading) {
            nameHeading.textContent = business.name;
        }

        // Load dashboard information
        await loadDashboardStats(businessId);

        await loadRecentReviews(businessId);

        await loadCustomerDropdown(businessId);

        // Initialize review platform filter
        setupReviewFilter(businessId);

        // Initialize Facebook integration
        setupFacebookConnection(businessId);

        setupGoogleConnection(businessId);

        // Initialize QR code
        setupBusinessQRCode(businessId);

        // Initialize forms
        setupCustomerForm(businessId);

        setupSendRequestForm(businessId);

    } catch (err) {

        console.error("Dashboard initialization error:", err);

        alert("An error occurred while loading your dashboard.");

    }

});


// 3. FETCH USER BUSINESS

async function fetchUserBusiness(userId) {

    console.log("Fetching business for user:", userId);

    const { data: business, error } = await window.reviewBoostClient
        .from('businesses')
        .select('business_id, name')
        .eq('user_id', userId)
        .maybeSingle();

    if (error) {

        console.error("Business lookup failed:", error.message);

        return null;

    }

    if (business) {
        return business;
    }

    // Create a business only when no record exists
    console.warn("No business found. Creating business record.");

    const { data: newBiz, error: createError } = await window.reviewBoostClient
        .from('businesses')
        .insert([{
            user_id: userId,
            name: "My Business",
            category: "General"
        }])
        .select('business_id, name')
        .single();

    if (createError) {

        console.error("Business creation failed:", createError.message);

        return null;

    }

    return newBiz;

}


// 4. FACEBOOK REVIEW SYNCHRONIZATION

// Requests Facebook reviews through a secure Supabase Edge Function.
// Facebook access tokens must remain on the server.

async function fetchFacebookReviews(businessId, forceRefresh = false) {

    if (forceRefresh) {
        fbReviewsCache.delete(businessId);
    }

    if (!fbReviewsCache.has(businessId)) {

        const request = (async () => {

            const { data, error } = await window.reviewBoostClient
                .functions.invoke('facebook-reviews', {
                    body: {
                        business_id: businessId
                    }
                });

            if (error) {
                throw error;
            }

            if (data?.error) {
                throw new Error(data.error);
            }

            return data;

        })();

        fbReviewsCache.set(businessId, request);

    }

    try {

        return await fbReviewsCache.get(businessId);

    } catch (err) {

        fbReviewsCache.delete(businessId);

        console.error("Facebook synchronization failed:", err.message);

        throw err;

    }

}


// 5. FACEBOOK CONNECTION SETUP

function setupFacebookConnection(businessId) {

    const connectBtn = document.getElementById('connect-facebook-btn');

    const syncBtn = document.getElementById('sync-facebook-btn');

    // Check current connection status
    checkFacebookConnection(businessId);


    // CONNECT FACEBOOK BUTTON

    if (connectBtn) {

        connectBtn.addEventListener('click', async () => {

            connectBtn.disabled = true;

            connectBtn.textContent = "Connecting...";

            try {

                const { data, error } = await window.reviewBoostClient
                    .functions.invoke('connect-facebook', {
                        body: {
                            business_id: businessId
                        }
                    });

                if (error) {
                    throw error;
                }

                if (!data?.authorization_url) {
                    throw new Error(
                        "Facebook authorization URL was not returned."
                    );
                }

                // Redirect user to Facebook authorization
                window.location.assign(data.authorization_url);

            } catch (err) {

                console.error("Facebook connection error:", err);

                alert("Unable to connect Facebook. Please try again.");

                connectBtn.disabled = false;

                connectBtn.textContent = "Connect Facebook";

            }

        });

    }


    
    // SYNCHRONIZE FACEBOOK REVIEWS BUTTON
    

    if (syncBtn) {

        syncBtn.addEventListener('click', async () => {

            syncBtn.disabled = true;

            syncBtn.textContent = "Synchronizing...";

            try {

                const result = await fetchFacebookReviews(
                    businessId,
                    true
                );

                // Refresh dashboard after synchronization
                await refreshDashboardReviews(businessId);

                const importedCount = Number(
                    result?.imported_count ?? 0
                );

                alert(
                    `Facebook synchronization completed. ` +
                    `${importedCount} new reviews imported.`
                );

            } catch (err) {

                console.error("Facebook sync error:", err);

                alert("Unable to synchronize Facebook reviews.");

            } finally {

                syncBtn.disabled = false;

                syncBtn.textContent = "Sync Facebook Reviews";

            }

        });

    }

}



// 6. CHECK FACEBOOK CONNECTION STATUS


async function checkFacebookConnection(businessId) {

    const statusDisplay = document.getElementById(
        'fb-connection-status'
    );

    const connectBtn = document.getElementById(
        'connect-facebook-btn'
    );

    const syncBtn = document.getElementById(
        'sync-facebook-btn'
    );

    const indicator = document.getElementById(
        'fb-status-indicator'
    );

    try {

        const { data, error } = await window.reviewBoostClient
            .from('facebook_connections')
            .select('page_name, page_id, is_active')
            .eq('business_id', businessId)
            .maybeSingle();

        if (error) {
            throw error;
        }

        const connected = data?.is_active === true;

        // Update connection status text
        if (statusDisplay) {

            statusDisplay.textContent = connected
                ? `Connected to ${data.page_name || 'Facebook Page'}`
                : "Facebook Page not connected";

        }

        // Update connection indicator
        if (indicator) {

            indicator.classList.toggle(
                'connected',
                connected
            );

            indicator.classList.toggle(
                'disconnected',
                !connected
            );

        }

        // Update connect button
        if (connectBtn) {

            connectBtn.textContent = connected
                ? "Reconnect Facebook"
                : "Connect Facebook";

        }

        // Only show sync button when connected
        if (syncBtn) {

            syncBtn.style.display = connected
                ? 'inline-block'
                : 'none';

        }

    } catch (err) {

        console.error(
            "Facebook connection status error:",
            err.message
        );

        if (statusDisplay) {
            statusDisplay.textContent =
                "Unable to check Facebook connection";
        }

    }

}


// ============================================================
// GOOGLE BUSINESS PROFILE INTEGRATION
// ============================================================

function setupGoogleConnection(businessId) {

    const connectBtn = document.getElementById('connect-google-btn');
    const syncBtn = document.getElementById('sync-google-btn');

    checkGoogleConnection(businessId);

    if (connectBtn) {
        connectBtn.addEventListener('click', async () => {
            connectBtn.disabled = true;
            connectBtn.textContent = "Connecting...";

            try {
                const { data, error } = await window.reviewBoostClient
                    .functions.invoke('connect-google', {
                        body: { business_id: businessId }
                    });

                if (error) throw error;
                if (!data?.authorization_url) {
                    throw new Error("Google authorization URL was not returned.");
                }

                window.location.assign(data.authorization_url);
            } catch (err) {
                console.error("Google connection error:", err);
                alert("Unable to connect Google. Please try again.");
                connectBtn.disabled = false;
                connectBtn.textContent = "Connect Google";
            }
        });
    }

    if (syncBtn) {
        syncBtn.addEventListener('click', async () => {
            syncBtn.disabled = true;
            syncBtn.textContent = "Synchronizing...";

            try {
                const { data, error } = await window.reviewBoostClient
                    .functions.invoke('google-reviews', {
                        body: { business_id: businessId }
                    });

                if (error) throw error;
                if (data?.error) throw new Error(data.error);

                await refreshDashboardReviews(businessId);

                alert(
                    `Google synchronization completed. ` +
                    `${data.imported_count ?? 0} reviews processed.`
                );
            } catch (err) {
                console.error("Google sync error:", err);
                alert(err.message || "Unable to synchronize Google reviews.");
            } finally {
                syncBtn.disabled = false;
                syncBtn.textContent = "Sync Google Reviews";
            }
        });
    }

}

async function checkGoogleConnection(businessId) {

    const statusDisplay = document.getElementById('google-connection-status');
    const statusIndicator = document.getElementById('google-status-indicator');
    const connectBtn = document.getElementById('connect-google-btn');
    const syncBtn = document.getElementById('sync-google-btn');

    try {
        const { data, error } = await window.reviewBoostClient
            .from('google_connections')
            .select('location_name, location_id, is_active')
            .eq('business_id', businessId)
            .maybeSingle();

        if (error) throw error;

        const connected = Boolean(data && data.is_active);

        if (statusDisplay) {
            statusDisplay.textContent = connected
                ? `Connected to ${data.location_name || 'Google Business Profile'}`
                : "Google Business Profile not connected";
        }

        if (statusIndicator) {
            statusIndicator.classList.toggle('connected', connected);
        }

        if (connectBtn) {
            connectBtn.textContent = connected
                ? "Reconnect Google"
                : "Connect Google";
        }
        if (statusIndicator) {
            statusIndicator.classList.toggle('connected', connected);
            statusIndicator.classList.toggle('disconnected', !connected);
        }

        if (syncBtn) {
            syncBtn.style.display = connected ? 'inline-block' : 'none';
        }
    } catch (err) {
        console.error("Google connection status error:", err.message);
        if (statusDisplay) {
            statusDisplay.textContent = "Unable to check Google connection";
        }
    }

}


// 7. DASHBOARD STATISTICS

async function loadDashboardStats(businessId) {

    try {

        const { data: reviews, error } = await window.reviewBoostClient
            .from('reviews')
            .select('rating, reply')
            .eq('business_id', businessId);

        if (error) {
            throw error;
        }

        const allReviews = reviews || [];

        const totalReviews = allReviews.length;

        // Calculate average rating
        const avgRating = totalReviews > 0
            ? (
                allReviews.reduce(
                    (total, review) =>
                        total + Number(review.rating || 0),
                    0
                ) / totalReviews
            ).toFixed(1)
            : "0.0";

        // Count reviews without replies
        const pendingReplies = allReviews.filter(
            review => !review.reply
        ).length;

        // Update dashboard cards
        const statCards = document.querySelectorAll(
            '.stat-number'
        );

        if (statCards.length >= 3) {

            statCards[0].textContent = totalReviews;

            statCards[1].innerHTML =
                `${avgRating} <span>/ 5</span>`;

            statCards[2].textContent = pendingReplies;

        }

    } catch (err) {

        console.error(
            "Error loading dashboard statistics:",
            err.message
        );

    }

}


// 8. LOAD RECENT REVIEWS

async function loadRecentReviews(businessId) {

    try {

        // Get selected platform
        const selectedPlatform =
            document.getElementById('review-platform-filter')?.value
            || 'all';

        // Build Supabase query
        let query = window.reviewBoostClient
            .from('reviews')
            .select(`
                created_at,
                rating,
                platform,
                text,
                customer_email,
                reviewer_name
            `)
            .eq('business_id', businessId)
            .order('created_at', { ascending: false });

        // Apply platform filter
        if (selectedPlatform !== 'all') {

            query = query.eq(
                'platform',
                selectedPlatform
            );

        }

        const { data: reviews, error } = await query;

        if (error) {
            throw error;
        }

        const tableBody = document.getElementById(
            'reviewsTableBody'
        );

        if (!tableBody) {
            return;
        }

        tableBody.innerHTML = '';

        // No reviews found
        if (!reviews || reviews.length === 0) {

            tableBody.innerHTML = `
                <tr>
                    <td colspan="5"
                        style="text-align:center; padding:20px;">
                        No reviews found.
                    </td>
                </tr>
            `;

            return;

        }

        // Display reviews
        reviews.forEach(review => {

            const date = review.created_at
                ? new Date(
                    review.created_at
                ).toLocaleDateString()
                : '-';

            const rating = Math.max(
                0,
                Math.min(
                    5,
                    Math.round(Number(review.rating) || 0)
                )
            );

            const stars =
                '★'.repeat(rating) +
                '☆'.repeat(5 - rating);

            const contactDisplay =
                review.customer_email ||
                review.reviewer_name ||
                'Anonymous';

            const tr = document.createElement('tr');

            const values = [
                date,
                stars,
                review.platform || '-',
                review.text || '-',
                contactDisplay
            ];

            values.forEach((value, index) => {

                const td = document.createElement('td');

                td.style.padding = '12px';

                td.style.borderBottom =
                    '1px solid #e5e7eb';

                // Safely display database content
                td.textContent = value;

                if (index === 1) {
                    td.style.color = '#f59e0b';
                }

                tr.appendChild(td);

            });

            tableBody.appendChild(tr);

        });

    } catch (err) {

        console.error(
            "Error loading reviews:",
            err.message
        );

    }

}


// 9. REVIEW PLATFORM FILTER

function setupReviewFilter(businessId) {

    const platformFilter = document.getElementById(
        'review-platform-filter'
    );

    if (!platformFilter) {
        return;
    }

    platformFilter.addEventListener('change', async () => {

        await loadRecentReviews(businessId);

    });

}


// 10. REFRESH DASHBOARD AFTER FACEBOOK SYNCHRONIZATION

async function refreshDashboardReviews(businessId) {

    await Promise.all([

        loadDashboardStats(businessId),

        loadRecentReviews(businessId)

    ]);

}


// 11. CUSTOMER DROPDOWN

async function loadCustomerDropdown(businessId) {

    try {

        const { data: customers, error } =
            await window.reviewBoostClient
                .from('customers')
                .select('*')
                .eq('business_id', businessId);

        if (error) {
            throw error;
        }

        const select = document.getElementById(
            's-customer'
        );

        if (!select) {
            return;
        }

        select.innerHTML = '';

        if (!customers || customers.length === 0) {

            select.appendChild(
                new Option("No customers yet", "")
            );

            return;

        }

        customers.forEach(customer => {

            const label =
                `${customer.name} (${customer.phone}) ` +
                `${customer.consent ? '' : '- no consent'}`;

            select.appendChild(
                new Option(
                    label,
                    customer.customer_id
                )
            );

        });

    } catch (err) {

        console.error(
            "Error loading customers:",
            err.message
        );

    }

}


// 12. CUSTOMER REGISTRATION FORM

function setupCustomerForm(businessId) {

    const form = document.getElementById(
        'customer-form'
    );

    if (!form) {
        return;
    }

    form.addEventListener('submit', async (e) => {

        e.preventDefault();

        const name = document.getElementById(
            'c-name'
        ).value.trim();

        const phone = document.getElementById(
            'c-phone'
        ).value.trim();

        const consent = document.getElementById(
            'c-consent'
        ).checked;

        if (!name || !phone) {

            alert(
                "Please enter both name and phone number."
            );

            return;

        }

        try {

            const { error } = await window.reviewBoostClient
                .from('customers')
                .insert([{
                    business_id: businessId,
                    name: name,
                    phone: phone.replace(/ /g, ""),
                    consent: consent
                }]);

            if (error) {
                throw error;
            }

            alert("Customer saved successfully!");

            form.reset();

            await loadCustomerDropdown(businessId);

        } catch (err) {

            console.error(
                "Error saving customer:",
                err.message
            );

            alert("Failed to save customer.");

        }

    });

}


// 13. SEND FEEDBACK REQUEST

function setupSendRequestForm(businessId) {

    const form = document.getElementById(
        'send-form'
    );

    if (!form) {
        return;
    }

    form.addEventListener('submit', async (e) => {

        e.preventDefault();

        const customerId = document.getElementById(
            's-customer'
        ).value;

        const channel = document.getElementById(
            's-channel'
        ).value;

        if (!customerId) {

            alert(
                "Please select a valid customer first."
            );

            return;

        }

        try {

            // Retrieve customer belonging to this business
            const { data: customer, error: custError } =
                await window.reviewBoostClient
                    .from('customers')
                    .select('*')
                    .eq('customer_id', customerId)
                    .eq('business_id', businessId)
                    .single();

            if (custError || !customer) {
                throw new Error("Customer not found.");
            }

            // Check customer consent
            if (!customer.consent) {

                alert(
                    "Action Blocked: This customer has not given consent."
                );

                return;

            }

            // Generate unique feedback token
            const token =
                crypto.randomUUID().replace(/-/g, '') +
                crypto.randomUUID().replace(/-/g, '');

            // Set request expiry to seven days
            const expiresAt = new Date(
                Date.now() +
                7 * 24 * 60 * 60 * 1000
            );

            // Save feedback request
            const { error: reqError } =
                await window.reviewBoostClient
                    .from('feedback_requests')
                    .insert([{
                        customer_id: customer.customer_id,
                        token: token,
                        channel: channel,
                        status: 'Sent',
                        expires_at: expiresAt.toISOString()
                    }]);

            if (reqError) {
                throw reqError;
            }

            // Generate feedback link
            const feedbackLink =
                `https://vannomeir.github.io/ReviewBoost/feedback.html?token=${encodeURIComponent(token)}`;

            // Gateway simulation
            console.log(
                `[Gateway Simulation - ${channel}] ` +
                `Sending link to ${customer.phone}: ${feedbackLink}`
            );

            alert(
                `Feedback request successfully created via ${channel}!`
            );

        } catch (err) {

            console.error(
                "Error sending feedback request:",
                err.message
            );

            alert("Failed to send request.");

        }

    });

}


// 14. BUSINESS QR CODE

function setupBusinessQRCode(businessId) {

    const publicFeedbackUrl =
        `https://vannomeir.github.io/ReviewBoost/feedback.html?business_id=${encodeURIComponent(businessId)}`;

    // Display public feedback URL
    const linkInput = document.getElementById(
        'public-link-input'
    );

    if (linkInput) {
        linkInput.value = publicFeedbackUrl;
    }

    // Generate QR code
    const qrContainer = document.getElementById(
        'qrcode'
    );

    if (
        qrContainer &&
        typeof QRCode !== 'undefined'
    ) {

        qrContainer.innerHTML = '';

        new QRCode(qrContainer, {

            text: publicFeedbackUrl,

            width: 150,

            height: 150,

            colorDark: "#000000",

            colorLight: "#ffffff",

            correctLevel: QRCode.CorrectLevel.H

        });

    }

    // Copy feedback link
    const copyBtn = document.getElementById(
        'copy-link-btn'
    );

    if (copyBtn) {

        copyBtn.onclick = async () => {

            try {

                await navigator.clipboard.writeText(
                    publicFeedbackUrl
                );

                alert(
                    "Feedback link copied to clipboard!"
                );

            } catch (err) {

                console.error("Copy failed:", err);

                alert("Unable to copy link.");

            }

        };

    }

}
