/* =====================================
   REALITY CHECK AFRICA
   NEARBY BUSINESS SEARCH
===================================== */

const searchInput = document.getElementById("locationSearch");
const countrySelect = document.getElementById("countrySelect");
const businessType = document.getElementById("businessType");
const searchButton = document.getElementById("searchButton");
const searchResults = document.getElementById("searchResults");


// MOBILE NAVIGATION

const menuToggle = document.getElementById("menuToggle");
const navLinks = document.querySelector(".nav-links");

if (menuToggle && navLinks) {
    menuToggle.addEventListener("click", () => {
        navLinks.classList.toggle("active");
        menuToggle.textContent =
            navLinks.classList.contains("active") ? "✕" : "☰";
    });
}


// DISTANCE CALCULATION

function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371;

    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;

    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1 * Math.PI / 180) *
        Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) ** 2;

    return R * 2 * Math.atan2(
        Math.sqrt(a),
        Math.sqrt(1 - a)
    );
}


// BUSINESS CATEGORY FILTERS

const categoryFilters = {
    restaurant: [
        ["amenity", "restaurant"],
        ["amenity", "fast_food"],
        ["amenity", "cafe"]
    ],

    hospital: [
        ["amenity", "hospital"],
        ["amenity", "clinic"],
        ["amenity", "doctors"]
    ],

    bank: [
        ["amenity", "bank"],
        ["amenity", "atm"]
    ],

    hotel: [
        ["tourism", "hotel"],
        ["tourism", "guest_house"],
        ["tourism", "hostel"]
    ],

    supermarket: [
        ["shop", "supermarket"]
    ],

    pharmacy: [
        ["amenity", "pharmacy"]
    ]
};

// FIND NEARBY BUSINESSES USING GOOGLE PLACES

async function performSearch(currentLocation = null) {

    const address = searchInput.value.trim();
    const country = countrySelect.value;
    const category = businessType.value;

   if (!address && !currentLocation) {
    alert("Please enter your address or use your current location.");
    searchInput.focus();
    return;
}

    if (!country) {
        alert("Please select your country.");
        countrySelect.focus();
        return;
    }

    searchButton.disabled = true;
    searchButton.textContent = "Searching...";

    searchResults.innerHTML =
        "<p class='search-message'>Finding your location...</p>";

    try {

        // STEP 1: LOAD GOOGLE PLACES

        const { Place } = await google.maps.importLibrary("places");

       // STEP 2: GET THE CUSTOMER'S LOCATION

let latitude;
let longitude;
let foundAddress;

if (currentLocation) {

    latitude = currentLocation.lat;
    longitude = currentLocation.lng;
    foundAddress = "Your current location";

} else {

    const locationResponse = await Place.searchByText({

        textQuery: `${address}, ${country}`,

        fields: [
            "displayName",
            "location",
            "formattedAddress"
        ],

        maxResultCount: 1

    });

    const locationResults = locationResponse.places || [];

    if (!locationResults.length || !locationResults[0].location) {

        throw new Error(
            "We couldn't find that address. Try a nearby landmark, street or town."
        );

    }

    latitude = locationResults[0].location.lat();
    longitude = locationResults[0].location.lng();

    foundAddress =
        locationResults[0].formattedAddress || `${address}, ${country}`;

}

        // STEP 3: MOVE THE MAP TO THE CUSTOMER

        if (window.rcaMap) {

            window.rcaMap.setCenter({
                lat: latitude,
                lng: longitude
            });

            window.rcaMap.setZoom(15);

            google.maps.event.trigger(window.rcaMap, "resize");

        }

        searchResults.innerHTML =
            "<p class='search-message'>Finding nearby businesses...</p>";

        // STEP 4: SELECT GOOGLE BUSINESS CATEGORY

        const googleTypes = {

            restaurant: ["restaurant"],
            hospital: ["hospital"],
            bank: ["bank"],
            hotel: ["lodging"],
            supermarket: ["supermarket"],
            pharmacy: ["pharmacy"]

        };

        const selectedTypes = googleTypes[category];

        if (!selectedTypes) {
            throw new Error("Please select a supported business category.");
        }

        // STEP 5: SEARCH GOOGLE PLACES WITHIN 3KM

        const nearbyResponse = await Place.searchNearby({

            fields: [
                "id",
                "displayName",
                "location",
                "formattedAddress",
                "nationalPhoneNumber",
                "websiteURI",
                "regularOpeningHours",
                "types"
            ],

            locationRestriction: {

                center: {
                    lat: latitude,
                    lng: longitude
                },

                radius: 3000

            },

            includedTypes: selectedTypes,

            maxResultCount: 20,

            rankPreference: "DISTANCE"

        });

        const googlePlaces = nearbyResponse.places || [];

        // STEP 6: CONVERT GOOGLE RESULTS

        const places = googlePlaces.map(place => {

            if (!place.location) return null;

            const lat = place.location.lat();
            const lon = place.location.lng();

            return {

                name: place.displayName || "Unnamed business",

                lat: lat,
                lon: lon,

                distance: calculateDistance(
                    latitude,
                    longitude,
                    lat,
                    lon
                ),

                address: place.formattedAddress || "",

                phone: place.nationalPhoneNumber || "",

                website: place.websiteURI || "",

                hours: place.regularOpeningHours?.weekdayDescriptions?.join(", ") || "",

                isRCA: false

            };

        }).filter(Boolean);

        // STEP 7: ADD VERIFIED REALITY CHECK AFRICA BUSINESSES

        const verifiedSnapshot = await db.collection("businesses")
            .where("status", "==", "verified")
            .get();

        verifiedSnapshot.forEach(doc => {

            const business = doc.data();

            const businessCategory = (business.category || "")
                .trim()
                .toLowerCase();

            const selectedCategory = category.trim().toLowerCase();

            if (businessCategory !== selectedCategory) return;

            if (
                typeof business.latitude !== "number" ||
                typeof business.longitude !== "number"
            ) return;

            const distance = calculateDistance(
                latitude,
                longitude,
                business.latitude,
                business.longitude
            );

            if (distance > 3) return;

            places.push({

                name: business.companyName || "Unnamed business",

                lat: business.latitude,
                lon: business.longitude,

                distance: distance,

                address: business.address || "",

                phone: business.phone || "",

                website: business.website || "",

                hours: "",

                description: business.description || "",

                openingHours: business.openingHours || {},

                isRCA: true,

                businessId: doc.id

            });

        });

        // STEP 8: SORT BY DISTANCE

        places.sort((a, b) => a.distance - b.distance);

        // STEP 9: SHOW BUSINESSES ON THE MAP

        if (window.rcaMap) {

            if (window.rcaMarkers) {

                window.rcaMarkers.forEach(marker => marker.setMap(null));

            }

            window.rcaMarkers = [];

            places.forEach(place => {

                const marker = new google.maps.Marker({

                    position: {
                        lat: place.lat,
                        lng: place.lon
                    },

                    map: window.rcaMap,

                    title: place.name

                });

                window.rcaMarkers.push(marker);

            });

        }

        // STEP 10: DISPLAY RESULTS

        displayResults(places, category, foundAddress);

    } catch (error) {

        console.error("Nearby search error:", error);

        searchResults.innerHTML = `
            <div class="search-message">
                ${escapeHTML(error.message || "Search failed. Please try again.")}
            </div>
        `;

    } finally {

        searchButton.disabled = false;
        searchButton.textContent = "Find Nearby ↗";

    }

}


// PREVENT HTML INJECTION

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}


// DISPLAY BUSINESS RESULTS

function displayResults(places, category, address) {

    if (!places.length) {
        searchResults.innerHTML = `
            <h3>No businesses found nearby.</h3>
            <p>Try another address or category.</p>
        `;
        return;
    }

    function createCard(place, index) {
        return `
            <div class="nearby-card">

                <div class="nearby-card-top">
                    <span>0${index + 1}</span>
                    <strong>${place.distance.toFixed(2)} km away</strong>
                </div>

                <h3>
    ${escapeHTML(place.name)}
    ${place.isRCA ? `
        <span class="verified-badge">
            ✓ Verified on Reality Check Africa
        </span>
    ` : ""}
</h3>

                <p>
    ${escapeHTML(place.address || "Address not available")}
</p>

${place.isRCA && place.businessId ? `
    <div class="nearby-review-summary"
         data-review-index="${index}">
        Loading rating...
    </div>
` : ""}

              <div class="nearby-card-actions">

    <button class="view-details-button"
        data-place-index="${index}">
        View Details ↗
    </button>

    <button class="get-directions-button"
        data-place-index="${index}">
        Get Directions ↗
    </button>

</div>
            </div>
        `;
    }

    searchResults.innerHTML = `
        <div class="results-heading">
            <span>NEARBY DISCOVERY</span>
            <h2>${places.length} places found</h2>
            <p>Near ${escapeHTML(address)}</p>
        </div>

        <div id="firstResult">
            ${createCard(places[0], 0)}
        </div>

        <div id="remainingResults" style="display:none;">
            ${places.slice(1).map((place, index) =>
                createCard(place, index + 1)
            ).join("")}
        </div>

        ${places.length > 1 ? `
            <button id="moreResultsButton" class="more-results-button">
                More ↓
            </button>
        ` : ""}

        <button id="goBackButton" class="go-back-button"
            style="display:none;">
            ← Go Back
        </button>
    `;

// =====================================
// LOAD EXPLORE CARD RATINGS
// =====================================

(async function loadExploreRatings() {

    const ratingElements = searchResults.querySelectorAll(
        ".nearby-review-summary"
    );

    for (const element of ratingElements) {

        const index = Number(element.dataset.reviewIndex);
        const place = places[index];

        if (!place || !place.businessId) continue;

        try {

            const snapshot = await db
                .collection("businesses")
                .doc(place.businessId)
                .collection("reviews")
                .get();

            if (snapshot.empty) {
                element.textContent = "☆ No reviews yet";
                continue;
            }

            const ratings = snapshot.docs.map(doc =>
                Number(doc.data().rating) || 0
            );

            const average = ratings.reduce(
                (total, rating) => total + rating, 0
            ) / ratings.length;

            element.textContent =
                "★ " + average.toFixed(1) +
                " / 5 · " + ratings.length +
                (ratings.length === 1 ? " review" : " reviews");

        } catch (error) {

            console.error("Explore rating error:", error);
            element.textContent = "Rating unavailable";

        }
    }

})();

    const moreButton = document.getElementById("moreResultsButton");
    const backButton = document.getElementById("goBackButton");
    const firstResult = document.getElementById("firstResult");
    const remainingResults = document.getElementById("remainingResults");

    if (moreButton) {
        moreButton.addEventListener("click", () => {
            firstResult.style.display = "none";
            remainingResults.style.display = "grid";
            moreButton.style.display = "none";
            backButton.style.display = "block";
        });
    }

    backButton.addEventListener("click", () => {
        firstResult.style.display = "block";
        remainingResults.style.display = "none";
        moreButton.style.display = "block";
        backButton.style.display = "none";
    });

    // BUSINESS DETAILS POPUP

searchResults.querySelectorAll(".view-details-button").forEach(button => {

    button.addEventListener("click", async () => {

        const place = places[Number(button.dataset.placeIndex)];

        // CREATE POPUP
        const modal = document.createElement("div");
        modal.className = "business-details-modal";

        const panel = document.createElement("div");
        panel.className = "business-details-panel";

        const closeButton = document.createElement("button");
        closeButton.className = "business-details-close";
        closeButton.textContent = "×";

        closeButton.addEventListener("click", () => modal.remove());

        const title = document.createElement("h2");
        title.textContent = place.name;

        const badge = document.createElement("p");

        if (place.isRCA) {
            badge.textContent = "✓ Verified on Reality Check Africa";
            badge.className = "verified-badge";
        }

        panel.append(closeButton, title);

        if (place.isRCA) panel.appendChild(badge);

        function addDetail(label, value) {
            const item = document.createElement("p");
            item.textContent = label + ": " + (value || "Not available");
            panel.appendChild(item);
        }

        addDetail("Address", place.address);
        addDetail("Distance", place.distance.toFixed(2) + " km");
        addDetail("Phone", place.phone);
        addDetail("Website", place.website);

        if (place.description) {
            addDetail("About this business", place.description);
        }

        // OPENING HOURS
        if (place.openingHours) {

            const heading = document.createElement("h3");
            heading.textContent = "Opening Hours";
            panel.appendChild(heading);

            const days = [
                "monday", "tuesday", "wednesday",
                "thursday", "friday", "saturday", "sunday"
            ];

            days.forEach(day => {

                const hours = place.openingHours[day];

                if (!hours) return;

                const item = document.createElement("p");

                item.textContent = day.charAt(0).toUpperCase() +
                    day.slice(1) + ": " +
                    (hours.closed ? "Closed" : hours.open + " - " + hours.close);

                panel.appendChild(item);

            });
        }

        // LOAD BUSINESS ANNOUNCEMENTS
        if (place.businessId) {

            const heading = document.createElement("h3");
            heading.textContent = "Latest Announcements";
            panel.appendChild(heading);

            const loading = document.createElement("p");
            loading.textContent = "Loading announcements...";
            panel.appendChild(loading);

            try {

                const snapshot = await db.collection("businesses")
                    .doc(place.businessId)
                    .collection("announcements")
                    .get();

                loading.remove();

                if (snapshot.empty) {

                    addDetail("Announcements", "No announcements yet");

                } else {

                    snapshot.forEach(doc => {

                        const announcement = doc.data();

                        const item = document.createElement("div");
                        item.className = "business-announcement-item";

                        const announcementTitle = document.createElement("h4");
                        announcementTitle.textContent = announcement.title || "";

                        const announcementDetails = document.createElement("p");
                        announcementDetails.textContent = announcement.details || "";

                        item.append(announcementTitle, announcementDetails);
                        panel.appendChild(item);

                    });

                }

            } catch (error) {

                loading.textContent = "Could not load announcements.";

                console.error("Announcement loading error:", error);

            }
        }

        // =====================================
// CUSTOMER REVIEWS
// =====================================

if (place.isRCA && place.businessId) {

    const reviewHeading = document.createElement("h3");
    reviewHeading.textContent = "Customer Reviews";
    panel.appendChild(reviewHeading);

    const reviewsList = document.createElement("div");
    reviewsList.className = "public-customer-reviews";
    reviewsList.textContent = "Loading reviews...";

    panel.appendChild(reviewsList);

    // LOAD REVIEWS
    async function loadPublicReviews() {

        try {

            const snapshot = await db.collection("businesses")
                .doc(place.businessId)
                .collection("reviews")
                .get();

            reviewsList.innerHTML = "";

            if (snapshot.empty) {
                reviewsList.textContent = "No customer reviews yet.";
            } else {

                snapshot.forEach(doc => {

                    const review = doc.data();

                    const card = document.createElement("div");
                    card.className = "customer-review-card";

                    const name = document.createElement("h4");
                    name.textContent = review.customerName || "Customer";

                    const rating = document.createElement("p");
                    rating.className = "customer-review-rating";

                    const stars = Math.max(0, Math.min(5, Number(review.rating) || 0));

                    rating.textContent =
                        "★".repeat(stars) + "☆".repeat(5 - stars);

                    const comment = document.createElement("p");
                    comment.textContent = review.comment || "";

                    card.append(name, rating, comment);
                    reviewsList.appendChild(card);

                });

            }

        } catch (error) {

            console.error("Review loading error:", error);
            reviewsList.textContent = "Unable to load reviews.";

        }
    }

    loadPublicReviews();

    // CUSTOMER REVIEW FORM
    const user = auth.currentUser;

    if (user) {

        const reviewForm = document.createElement("form");
        reviewForm.className = "customer-review-form";

        const formHeading = document.createElement("h3");
        formHeading.textContent = "Leave a Review";

        const ratingLabel = document.createElement("label");
        ratingLabel.textContent = "Your Rating";

        const ratingSelect = document.createElement("select");
        ratingSelect.required = true;
        ratingSelect.innerHTML = `
            <option value="">Choose a rating</option>
            <option value="5">★★★★★ - Excellent</option>
            <option value="4">★★★★ - Very Good</option>
            <option value="3">★★★ - Good</option>
            <option value="2">★★ - Fair</option>
            <option value="1">★ - Poor</option>
        `;

        ratingLabel.appendChild(ratingSelect);

        const commentLabel = document.createElement("label");
        commentLabel.textContent = "Your Comment";

        const commentInput = document.createElement("textarea");
        commentInput.placeholder = "Share your experience...";
        commentInput.maxLength = 1000;
        commentInput.required = true;

        commentLabel.appendChild(commentInput);

        const submitButton = document.createElement("button");
        submitButton.type = "submit";
        submitButton.textContent = "Submit Review";

        const message = document.createElement("p");

        reviewForm.append(
            formHeading,
            ratingLabel,
            commentLabel,
            submitButton,
            message
        );

        panel.appendChild(reviewForm);

        // LOAD CUSTOMER'S EXISTING REVIEW
        const ownReviewRef = db.collection("businesses")
            .doc(place.businessId)
            .collection("reviews")
            .doc(user.uid);

        try {

            const ownReview = await ownReviewRef.get();

            if (ownReview.exists) {

                const data = ownReview.data();

                ratingSelect.value = String(data.rating || "");
                commentInput.value = data.comment || "";

                submitButton.textContent = "Update Review";

            }

        } catch (error) {

            console.error("Could not load your existing review:", error);

        }

        // SUBMIT OR UPDATE REVIEW
        reviewForm.addEventListener("submit", async event => {

            event.preventDefault();

            const rating = Number(ratingSelect.value);
            const comment = commentInput.value.trim();

            if (!rating || rating < 1 || rating > 5 || !comment) {
                message.textContent = "Please select a rating and write a comment.";
                return;
            }

            submitButton.disabled = true;
            message.textContent = "Submitting your review...";

            try {

                const customerName =
                    user.displayName ||
                    user.email?.split("@")[0] ||
                    "Customer";

                await ownReviewRef.set({

                    customerUid: user.uid,
                    customerName: customerName,
                    rating: rating,
                    comment: comment,
                    createdAt: firebase.firestore.FieldValue.serverTimestamp()

                });

                message.textContent = "Your review has been saved successfully!";

                submitButton.textContent = "Update Review";

                await loadPublicReviews();

            } catch (error) {

                console.error("Review submission error:", error);

                message.textContent =
                    error.code === "permission-denied"
                    ? "Reviews are currently unavailable for this business."
                    : "Could not submit your review. Please try again.";

            } finally {

                submitButton.disabled = false;

            }

        });

    } else {

        const loginMessage = document.createElement("p");
        loginMessage.textContent = "Please log in to leave a customer review.";
        panel.appendChild(loginMessage);

    }

}

        modal.appendChild(panel);
        document.body.appendChild(modal);

        modal.addEventListener("click", event => {
            if (event.target === modal) modal.remove();
        });

   });

});

// GET DIRECTIONS

searchResults.querySelectorAll(".get-directions-button").forEach(button => {

    button.addEventListener("click", async () => {

        const place = places[Number(button.dataset.placeIndex)];

        const latitude = place.lat ??
            (typeof place.location?.lat === "function"
                ? place.location.lat()
                : place.location?.lat);

        const longitude = place.lon ??
            place.lng ??
            (typeof place.location?.lng === "function"
                ? place.location.lng()
                : place.location?.lng);

        if (!Number.isFinite(Number(latitude)) ||
            !Number.isFinite(Number(longitude))) {

            alert("This business does not have valid map coordinates.");
            return;
        }

        button.disabled = true;
        button.textContent = "Finding route...";

        try {

            // CHOOSE STARTING POINT

            const startingAddress = prompt(
                "Enter your starting address, or leave blank to use your current location:"
            );

            let origin;

            if (startingAddress && startingAddress.trim()) {

                const { Place } =
                    await google.maps.importLibrary("places");

                const response = await Place.searchByText({

                    textQuery: `${startingAddress.trim()}, ${countrySelect.value}`,

                    fields: ["location", "formattedAddress"],

                    maxResultCount: 1

                });

                if (!response.places || !response.places.length ||
                    !response.places[0].location) {

                    throw new Error("Starting address not found.");

                }

                const startingLocation = response.places[0].location;

                origin = {
                    lat: startingLocation.lat(),
                    lng: startingLocation.lng()
                };

            } else {

                // USE CURRENT LOCATION ONLY IF ADDRESS IS LEFT BLANK

                if (!navigator.geolocation) {
                    throw new Error("Your browser does not support location services.");
                }

                const position = await new Promise((resolve, reject) => {

                    navigator.geolocation.getCurrentPosition(
                        resolve,
                        reject,
                        {
                            enableHighAccuracy: true,
                            timeout: 15000,
                            maximumAge: 0
                        }
                    );

                });

                origin = {
                    lat: position.coords.latitude,
                    lng: position.coords.longitude
                };

            }

            // DESTINATION

            const destination = {
                lat: Number(latitude),
                lng: Number(longitude)
            };

            // CALCULATE ROUTE

            const { Route } =
                await google.maps.importLibrary("routes");

            const result = await Route.computeRoutes({

                origin: origin,

                destination: destination,

                travelMode: "DRIVING",

                computeAlternativeRoutes: true,

                fields: [
                    "path",
                    "distanceMeters",
                    "durationMillis",
                    "viewport"
                ]

            });

            if (!result.routes || !result.routes.length) {
                throw new Error("No route found.");
            }

            // REMOVE PREVIOUS ROUTES

            if (window.rcaRoutePolylines) {

                window.rcaRoutePolylines.forEach(line => {
                    line.setMap(null);
                });

            }

            window.rcaRoutePolylines = [];

            // DISPLAY ROUTES

            result.routes.forEach((route, index) => {

                const lines = route.createPolylines({

                    polylineOptions: {

                        map: window.rcaMap,

                        strokeWeight: index === 0 ? 7 : 4,

                        strokeOpacity: index === 0 ? 1 : 0.5

                    }

                });

                window.rcaRoutePolylines.push(...lines);

            });

            // ZOOM TO ROUTE

            window.rcaMap.fitBounds(result.routes[0].viewport);

            // ROUTE INFORMATION

            const bestRoute = result.routes[0];

            const distance =
                (bestRoute.distanceMeters / 1000).toFixed(2);

            const minutes = Math.ceil(
                bestRoute.durationMillis / 60000
            );

            let routePanel =
                document.getElementById("rcaRoutePanel");

            if (!routePanel) {

                routePanel = document.createElement("div");

                routePanel.id = "rcaRoutePanel";

                document.querySelector(".map-container")
                    .appendChild(routePanel);

            }

            routePanel.innerHTML = `

                <h3>Your Journey</h3>

                <p>
                    Destination: ${escapeHTML(place.name)}
                </p>

                <div class="route-information">

                    <div>
                        <strong>${distance} km</strong>
                        <span>Distance</span>
                    </div>

                    <div>
                        <strong>${minutes} min</strong>
                        <span>Estimated time</span>
                    </div>

                </div>

                <a
                    class="start-navigation-button"
                    href="https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${destination.lat},${destination.lng}&travelmode=driving"
                    target="_blank"
                    rel="noopener noreferrer">

                    Start Navigation ↗

                </a>

            `;

            routePanel.scrollIntoView({
                behavior: "smooth",
                block: "nearest"
            });

            button.textContent = "Route Found ✓";

        } catch (error) {

            console.error("Route calculation error:", error);

            alert(
                error.message === "Starting address not found."
                    ? "We couldn't find that starting address. Please try another address."
                    : "We couldn't calculate this route. Please try again."
            );

            button.textContent = "Get Directions ↗";

        } finally {

            button.disabled = false;

        }

    });

});

}

// SEARCH BUTTON

searchButton.addEventListener("click", performSearch);

// USE MY CURRENT LOCATION

const exploreMyLocationBtn =
    document.getElementById("exploreMyLocationBtn");

if (exploreMyLocationBtn) {

    exploreMyLocationBtn.addEventListener("click", () => {

        if (!countrySelect.value) {
            alert("Please select your country first.");
            countrySelect.focus();
            return;
        }

        if (!navigator.geolocation) {
            alert("Your browser does not support location services.");
            return;
        }

        exploreMyLocationBtn.disabled = true;
        exploreMyLocationBtn.textContent = "Getting location...";

        navigator.geolocation.getCurrentPosition(

            (position) => {

                const currentLocation = {
                    lat: position.coords.latitude,
                    lng: position.coords.longitude
                };

                searchInput.value = "My Current Location";

                performSearch(currentLocation).finally(() => {

                    exploreMyLocationBtn.disabled = false;
                    exploreMyLocationBtn.textContent =
                        "📍 Use My Current Location";

                });

            },

            (error) => {

                console.error("Explore location error:", error);

                if (error.code === 1) {
                    alert("Location permission denied. Please allow location access in your browser settings.");
                } else if (error.code === 2) {
                    alert("Your device could not determine your location. Check your device location settings.");
                } else if (error.code === 3) {
                    alert("Location request timed out. Please try again.");
                } else {
                    alert("Unable to get your location. Please try again.");
                }

                exploreMyLocationBtn.disabled = false;
                exploreMyLocationBtn.textContent =
                    "📍 Use My Current Location";

            },

            {
                enableHighAccuracy: true,
                timeout: 20000,
                maximumAge: 0
            }

        );

    });

}

// PRESS ENTER TO SEARCH

searchInput.addEventListener("keydown", event => {
    if (event.key === "Enter") {
        performSearch();
    }
});


// QUICK CATEGORY BUTTONS

document.querySelectorAll(".quick-categories a").forEach(link => {

    link.addEventListener("click", event => {

        event.preventDefault();

        const text = link.textContent.toLowerCase();

        if (text.includes("hospital")) businessType.value = "hospital";
        if (text.includes("bank")) businessType.value = "bank";
        if (text.includes("restaurant")) businessType.value = "restaurant";
        if (text.includes("hotel")) businessType.value = "hotel";

        searchInput.focus();

    });

});


// CATEGORY CARDS

document.querySelectorAll(".category-card").forEach(card => {

    card.addEventListener("click", event => {

        event.preventDefault();

        const text = card.querySelector("h3").textContent.toLowerCase();

        if (text.includes("hospital")) businessType.value = "hospital";
        else if (text.includes("bank")) businessType.value = "bank";
        else if (text.includes("restaurant")) businessType.value = "restaurant";
        else if (text.includes("hotel")) businessType.value = "hotel";
        else if (text.includes("shopping")) businessType.value = "supermarket";

        document.querySelector("#home").scrollIntoView({
            behavior: "smooth"
        });

        searchInput.focus();

    });

});


// FOOTER YEAR

const footerText = document.querySelector(".footer-bottom span");

if (footerText) {
    footerText.textContent =
        `© ${new Date().getFullYear()} REALITY CHECK AFRICA. All rights reserved.`;
}

console.log("REALITY CHECK AFRICA search system loaded.");

// =====================================
// FIREBASE LOGIN AND REGISTRATION
// =====================================

const authModal = document.getElementById("authModal");
const loginBtn = document.getElementById("loginBtn");
const signupBtn = document.getElementById("signupBtn");
const authClose = document.getElementById("authClose");

const authTitle = document.getElementById("authTitle");
const authDescription = document.getElementById("authDescription");
const authSubmit = document.getElementById("authSubmit");
const authForm = document.getElementById("authForm");

const nameGroup = document.getElementById("nameGroup");
const confirmGroup = document.getElementById("confirmGroup");
const authSwitch = document.getElementById("authSwitch");

let authMode = "login";

function openAuth(mode) {

    authMode = mode;
    authModal.classList.add("active");
    authForm.reset();

    document.getElementById("authMessage").textContent = "";

    if (mode === "signup") {

        authTitle.textContent = "Create Account";
        authDescription.textContent = "Join REALITY CHECK AFRICA today.";
        authSubmit.textContent = "Create Account";

        nameGroup.hidden = false;
        confirmGroup.hidden = false;

        authSwitch.innerHTML =
            'Already have an account? <button type="button" id="switchAuth">Log In</button>';

    } else {

        authTitle.textContent = "Welcome Back";
        authDescription.textContent = "Log in to continue exploring.";
        authSubmit.textContent = "Log In";

        nameGroup.hidden = true;
        confirmGroup.hidden = true;

        authSwitch.innerHTML =
            'Don\'t have an account? <button type="button" id="switchAuth">Sign Up</button>';
    }
}

// OPEN LOGIN
loginBtn.addEventListener("click", () => {
    openAuth("login");
});

// OPEN SIGNUP
signupBtn.addEventListener("click", () => {
    openAuth("signup");
});

// SWITCH LOGIN AND SIGNUP
authSwitch.addEventListener("click", (event) => {

    if (event.target.id === "switchAuth") {
        openAuth(authMode === "login" ? "signup" : "login");
    }

});

// CLOSE MODAL
authClose.addEventListener("click", () => {
    authModal.classList.remove("active");
});

authModal.addEventListener("click", (event) => {

    if (event.target === authModal) {
        authModal.classList.remove("active");
    }

});

// FIREBASE AUTHENTICATION
authForm.addEventListener("submit", async (event) => {

    event.preventDefault();

    const message = document.getElementById("authMessage");

    const email = document.getElementById("authEmail").value.trim();
    const password = document.getElementById("authPassword").value;

    const fullName = document.getElementById("fullName").value.trim();
    const confirmPassword = document.getElementById("confirmPassword").value;

    message.textContent = "";

    if (authMode === "signup") {

        if (!fullName) {
            message.textContent = "Please enter your full name.";
            return;
        }

        if (password !== confirmPassword) {
            message.textContent = "Your passwords do not match.";
            return;
        }

        if (password.length < 6) {
            message.textContent = "Password must contain at least 6 characters.";
            return;
        }
    }

    authSubmit.disabled = true;
    authSubmit.textContent = "Please wait...";

    try {

if (authMode === "signup") {

    const result = await auth.createUserWithEmailAndPassword(
        email,
        password
    );

    await result.user.updateProfile({
        displayName: fullName
    });

    await db.collection("users").doc(result.user.uid).set({
        fullName: fullName,
        email: email,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    message.textContent = "Account created successfully!";

} else {

    await auth.signInWithEmailAndPassword(
        email,
        password
    );

    message.textContent = "Login successful!";

}


        setTimeout(() => {
            authModal.classList.remove("active");
            authForm.reset();
        }, 1200);

    } catch (error) {

        const errorMessages = {
            "auth/email-already-in-use": "This email already has an account.",
            "auth/invalid-email": "Please enter a valid email address.",
            "auth/weak-password": "Your password is too weak.",
            "auth/user-not-found": "No account was found with this email.",
            "auth/wrong-password": "Incorrect email or password.",
            "auth/invalid-credential": "Incorrect email or password.",
            "auth/network-request-failed": "Check your internet connection."
        };

        message.textContent =
            errorMessages[error.code] ||
            "Something went wrong. Please try again.";

        console.error("Firebase authentication error:", error);

    } finally {

        authSubmit.disabled = false;
        authSubmit.textContent =
            authMode === "signup" ? "Create Account" : "Log In";

    }

});

console.log("Firebase authentication loaded successfully.");

// =====================================
// USER ACCOUNT DISPLAY
// =====================================

const accountIcon = document.getElementById("accountIcon");

function updateAccountDisplay(user) {

    const accountEmail = document.getElementById("accountEmail");
    const accountInitials = document.getElementById("accountInitials");

    if (user) {

        loginBtn.hidden = true;
        signupBtn.hidden = true;
        accountIcon.hidden = false;

        accountEmail.textContent = user.email || "No email available";

        const name = user.displayName || user.email.split("@")[0];

        const initials = name
            .split(/[\s._-]+/)
            .filter(Boolean)
            .slice(0, 2)
            .map(word => word[0].toUpperCase())
            .join("");

        accountInitials.textContent = initials || "U";

    } else {

        loginBtn.hidden = false;
        signupBtn.hidden = false;
        accountIcon.hidden = true;
        accountDropdown.hidden = true;

    }

}

// Monitor Firebase login status
auth.onAuthStateChanged((user) => {
    updateAccountDisplay(user);
});

console.log("Account display system loaded successfully.");

// =====================================
// ACCOUNT DROPDOWN AND LOGOUT
// =====================================

const accountDropdown = document.getElementById("accountDropdown");
const logoutBtn = document.getElementById("logoutBtn");

const addAccountBtn = document.getElementById("addAccountBtn");

addAccountBtn.addEventListener("click", async () => {

    try {
        accountDropdown.hidden = true;
        await auth.signOut();
        openAuth("login");

    } catch (error) {
        console.error("Account switching error:", error);
        alert("Could not switch accounts. Please try again.");
    }

});

// Open and close account menu
accountIcon.addEventListener("click", () => {
    accountDropdown.hidden = !accountDropdown.hidden;
});

// Close menu when clicking elsewhere
document.addEventListener("click", (event) => {

    if (
        !accountIcon.contains(event.target) &&
        !accountDropdown.contains(event.target)
    ) {
        accountDropdown.hidden = true;
    }

});

// Log out
logoutBtn.addEventListener("click", async () => {

    try {
        await auth.signOut();
        accountDropdown.hidden = true;
        console.log("Logged out successfully.");

    } catch (error) {
        console.error("Logout error:", error);
        alert("Could not log out. Please try again.");
    }

});

console.log("Account dropdown loaded successfully.");

// =====================================
// PAGE-STYLE NAVIGATION
// =====================================

const pageNavigationLinks = document.querySelectorAll(".nav-links a");

const pageSections = [
    "home",
    "explore",
    "navigate",
    "about",
    "howItWorks",
    "business",
    "businessRegistration",
    "businessDashboard",
    "adminDashboard"
];

function showPage(pageId) {

    // Hide all main sections
    pageSections.forEach(id => {
        const section = document.getElementById(id);

        if (section) {
            section.style.display = "none";
        }
    });

    // Hide trust section
    const trust = document.querySelector(".trust-section");

    if (trust) {
        trust.style.display = "none";
    }

    // Hide registration and dashboard
    const registration = document.getElementById("businessRegistration");
    const dashboard = document.getElementById("businessDashboard");

    if (registration) registration.hidden = true;
    if (dashboard) dashboard.hidden = true;

    // Show selected section
    const selectedPage = document.getElementById(pageId);

    if (selectedPage) {
        selectedPage.style.display = "block";

        if (pageId === "businessRegistration") {
            selectedPage.hidden = false;
        }

        if (pageId === "businessDashboard") {
            selectedPage.hidden = false;
        }

        if (pageId === "adminDashboard") {
    selectedPage.hidden = false;
}
    }

    // INITIALIZE NAVIGATE MAP

if (pageId === "navigate") {

    setTimeout(() => {

        if (typeof window.initializeNavigateMap === "function") {

            window.initializeNavigateMap();

            if (window.rcaNavigateMap instanceof google.maps.Map) {
    google.maps.event.trigger(window.rcaNavigateMap, "resize");
    return;
}
        }

    }, 300);

}

    // Show trust section on Home
    if (pageId === "home" && trust) {
        trust.style.display = "grid";
    }

    // Update active navigation
    pageNavigationLinks.forEach(link => {
        link.classList.toggle(
            "active",
            link.getAttribute("href") === `#${pageId}`
        );
    });

    window.scrollTo({
        top: 0,
        behavior: "smooth"
    });
}


// Navigation clicks
pageNavigationLinks.forEach(link => {

    link.addEventListener("click", function(event) {

        event.preventDefault();

        const pageId = this.getAttribute("href").replace("#", "");

        showPage(pageId);

    });

});

showPage("home");

console.log("Page navigation loaded successfully.");

// =====================================
// BUSINESS SECTION NAVIGATION
// =====================================

const registerBusinessBtn = document.getElementById("registerBusinessBtn");
const findBusinessBtn = document.getElementById("findBusinessBtn");

if (registerBusinessBtn) {

    registerBusinessBtn.addEventListener("click", () => {

        showPage("businessRegistration");

    });

}

if (findBusinessBtn) {

    findBusinessBtn.addEventListener("click", () => {

        showPage("explore");

    });

}

// =====================================
// BUSINESS REGISTRATION SYSTEM
// =====================================

const businessRegistrationForm = document.getElementById("businessRegistrationForm");

if (businessRegistrationForm) {

    businessRegistrationForm.addEventListener("submit", async (e) => {

        e.preventDefault();

        const user = auth.currentUser;
        const message = document.getElementById("businessRegistrationMessage");
        const submitBtn = document.getElementById("submitBusinessBtn");

        if (!user) {
            message.textContent = "Please log in before registering your business.";
            message.style.color = "#ff7777";
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = "Submitting...";

        try {
 
// GET BUSINESS LOCATION COORDINATES
const businessLocationQuery = [
    document.getElementById("companyAddress").value.trim(),
    document.getElementById("companyState").value.trim(),
    document.getElementById("companyCountry").value
].filter(Boolean).join(", ");

const locationUrl = new URL(
    "https://nominatim.openstreetmap.org/search"
);

locationUrl.searchParams.set("q", businessLocationQuery);
locationUrl.searchParams.set("format", "jsonv2");
locationUrl.searchParams.set("limit", "1");

const locationResponse = await fetch(locationUrl);
const locationData = await locationResponse.json();

if (!locationData.length) {
    throw new Error("Business address could not be located. Please enter a more complete address.");
}

const businessData = {
    ownerUid: user.uid,
    companyName: document.getElementById("companyName").value.trim(),
    category: document.getElementById("companyCategory").value,
    country: document.getElementById("companyCountry").value,
    state: document.getElementById("companyState").value.trim(),
    address: document.getElementById("companyAddress").value.trim(),
    phone: document.getElementById("companyPhone").value.trim(),
    email: document.getElementById("companyEmail").value.trim(),
    website: document.getElementById("companyWebsite").value.trim(),
    description: document.getElementById("companyDescription").value.trim(),

    // SAVED LOCATION COORDINATES
    latitude: Number(locationData[0].lat),
    longitude: Number(locationData[0].lon),

    status: "pending",
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
};

await db.collection("businesses").add(businessData);
            message.textContent = "Business registration submitted successfully! Awaiting review.";
            message.style.color = "#6ee7a8";

            businessRegistrationForm.reset();

        } catch (error) {

            console.error("Business registration error:", error);

            message.textContent = "Registration failed. Please try again.";
            message.style.color = "#ff7777";

        }

        submitBtn.disabled = false;
        submitBtn.textContent = "Submit Business Registration";

    });

}

// =====================================
// BUSINESS DASHBOARD ACCESS
// =====================================

let currentBusinessId = null;

const businessDashboardNav = document.getElementById("businessDashboardNav");
const businessDashboard = document.getElementById("businessDashboard");

// OPEN BUSINESS DASHBOARD
if (businessDashboardNav && businessDashboard) {

    businessDashboardNav.addEventListener("click", (e) => {

        e.preventDefault();

        showPage("businessDashboard");

    });

}


// CHECK USER LOGIN AND BUSINESS REGISTRATION
auth.onAuthStateChanged(async (user) => {

    if (!user) {
        businessDashboardNav.hidden = true;
        businessDashboard.hidden = true;
        currentBusinessId = null;
        return;
    }

    try {
        const snapshot = await db.collection("businesses")
            .where("ownerUid", "==", user.uid)
            .limit(1)
            .get();

        // Prevent an old login request from updating the dashboard
        if (auth.currentUser?.uid !== user.uid) return;

        if (snapshot.empty) {
            businessDashboardNav.hidden = true;
            businessDashboard.hidden = true;
            currentBusinessId = null;
            return;
        }

        const businessDoc = snapshot.docs[0];
        const business = businessDoc.data() || {};

        currentBusinessId = businessDoc.id;
        businessDashboardNav.hidden = false;

        // Load business application status
        const statusElement = document.getElementById("businessApplicationStatus");

        if (statusElement) {
            statusElement.textContent =
                (business.status || "pending").toUpperCase();
        }

        // Safely load dashboard fields
        const fields = {
            updateBusinessName: business.companyName,
            updateBusinessPhone: business.phone,
            updateBusinessEmail: business.email,
            updateBusinessWebsite: business.website,
            updateBusinessAddress: business.address,
            updateBusinessCategory: business.category,
            updateBusinessDescription: business.description
        };

        Object.entries(fields).forEach(([id, value]) => {
            const element = document.getElementById(id);

            if (element) {
                element.value = value || "";
            } else {
                console.warn(`Business Dashboard: Missing element #${id}`);
            }
        });

        // Load opening hours, announcements and customer reviews
loadBusinessOpeningHours();
loadBusinessAnnouncements();
loadBusinessReviews();

        console.log("Business dashboard loaded successfully!");

    } catch (error) {
        console.error("Business dashboard loading error:", error);
        alert("Unable to load your business dashboard. Please refresh and try again.");
    }
});


// =====================================
// BUSINESS INFORMATION UPDATE SYSTEM
// =====================================

const businessUpdateForm = document.getElementById("businessUpdateForm");

if (businessUpdateForm) {

    businessUpdateForm.addEventListener("submit", async (e) => {

        e.preventDefault();

        const message = document.getElementById("businessUpdateMessage");
        const button = businessUpdateForm.querySelector("button[type='submit']");
        const user = auth.currentUser;

        if (!message || !button) {
            console.error("Business update form is missing required elements.");
            return;
        }

        if (!user || !currentBusinessId) {
            message.textContent = "Please log in and make sure your business is registered.";
            message.style.color = "#ff7777";
            return;
        }

        button.disabled = true;
        button.textContent = "Saving...";

        try {

            const fieldIds = [
                "updateBusinessName",
                "updateBusinessPhone",
                "updateBusinessEmail",
                "updateBusinessWebsite",
                "updateBusinessAddress",
                "updateBusinessCategory",
                "updateBusinessDescription"
            ];

            const fields = {};

            for (const id of fieldIds) {
                const element = document.getElementById(id);

                if (!element) {
                    throw new Error(`Missing form field: ${id}`);
                }

                fields[id] = element.value.trim();
            }

            const updatedBusinessData = {
                companyName: fields.updateBusinessName,
                phone: fields.updateBusinessPhone,
                email: fields.updateBusinessEmail,
                website: fields.updateBusinessWebsite,
                address: fields.updateBusinessAddress,
                category: fields.updateBusinessCategory,
                description: fields.updateBusinessDescription,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            };

            await db.collection("businesses")
                .doc(currentBusinessId)
                .update(updatedBusinessData);

            message.textContent = "Business information updated successfully!";
            message.style.color = "#6ee7a8";

        } catch (error) {

            console.error("Business update error:", error);

            message.textContent = "Update failed. Please check your information and try again.";
            message.style.color = "#ff7777";

        } finally {

            button.disabled = false;
            button.textContent = "Save Changes";

        }

    });

}

// =====================================
// BUSINESS ANNOUNCEMENTS SYSTEM
// =====================================

const businessAnnouncementForm = document.getElementById("businessAnnouncementForm");


// LOAD BUSINESS ANNOUNCEMENTS
async function loadBusinessAnnouncements() {

    const announcementsList = document.getElementById("businessAnnouncementsList");

    if (!announcementsList || !currentBusinessId) return;

    announcementsList.innerHTML = "<p>Loading announcements...</p>";

    try {

        const snapshot = await db.collection("businesses")
            .doc(currentBusinessId)
            .collection("announcements")
            .get();

        announcementsList.innerHTML = "";

        if (snapshot.empty) {
            announcementsList.innerHTML =
                "<p>No announcements published yet.</p>";
            return;
        }

        const announcements = [];

        snapshot.forEach((doc) => {
            announcements.push(doc.data());
        });

        announcements.sort((a, b) => {
            const dateA = a.createdAt?.toDate().getTime() || 0;
            const dateB = b.createdAt?.toDate().getTime() || 0;

            return dateB - dateA;
        });

        announcements.forEach((announcement) => {

            const card = document.createElement("div");
            card.className = "announcement-card";

            const title = document.createElement("h4");
            title.textContent = announcement.title;

            const details = document.createElement("p");
            details.textContent = announcement.details;

            const date = document.createElement("small");

            if (announcement.createdAt) {
                date.textContent = announcement.createdAt
                    .toDate()
                    .toLocaleString();
            } else {
                date.textContent = "Recently published";
            }

            card.appendChild(title);
            card.appendChild(details);
            card.appendChild(date);

            announcementsList.appendChild(card);

        });

    } catch (error) {

        console.error("Announcement loading error:", error);

        announcementsList.innerHTML =
            "<p>Could not load announcements.</p>";

    }
}


// PUBLISH NEW ANNOUNCEMENT
if (businessAnnouncementForm) {

    businessAnnouncementForm.addEventListener("submit", async (e) => {

        e.preventDefault();

        const user = auth.currentUser;

        const title = document.getElementById("announcementTitle")
            .value.trim();

        const details = document.getElementById("announcementDetails")
            .value.trim();

        const message = document.getElementById("announcementMessage");

        const button = businessAnnouncementForm.querySelector(
            "button[type='submit']"
        );

        if (!user || !currentBusinessId) {
            message.textContent = "Please log in to your business account.";
            message.style.color = "#ff7777";
            return;
        }

        if (!title || !details) {
            message.textContent = "Please complete both announcement fields.";
            message.style.color = "#ff7777";
            return;
        }

        button.disabled = true;
        button.textContent = "Publishing...";

        try {

            await db.collection("businesses")
                .doc(currentBusinessId)
                .collection("announcements")
                .add({

                    ownerUid: user.uid,

                    title: title,

                    details: details,

                    createdAt: firebase.firestore.FieldValue.serverTimestamp()

                });

            message.textContent = "Announcement published successfully!";
            message.style.color = "#6ee7a8";

            businessAnnouncementForm.reset();

            await loadBusinessAnnouncements();

        } catch (error) {

            console.error("Announcement publishing error:", error);

            message.textContent = "Could not publish announcement. Please try again.";
            message.style.color = "#ff7777";

        }

        button.disabled = false;
        button.textContent = "Publish Announcement";

    });

}

// =====================================
// BUSINESS OPENING HOURS SYSTEM
// =====================================

const openingHoursDays = [
    { name: "Monday", key: "monday" },
    { name: "Tuesday", key: "tuesday" },
    { name: "Wednesday", key: "wednesday" },
    { name: "Thursday", key: "thursday" },
    { name: "Friday", key: "friday" },
    { name: "Saturday", key: "saturday" },
    { name: "Sunday", key: "sunday" }
];


// LOAD SAVED OPENING HOURS
async function loadBusinessOpeningHours() {

    if (!currentBusinessId) return;

    const businessId = currentBusinessId;

    try {

        const doc = await db.collection("businesses")
            .doc(businessId)
            .get();

        if (!doc.exists || currentBusinessId !== businessId) return;

        const business = doc.data() || {};
        const savedHours = business.openingHours || {};

        openingHoursDays.forEach((day) => {

            const openInput = document.getElementById(
                `hours${day.name}Open`
            );

            const closeInput = document.getElementById(
                `hours${day.name}Close`
            );

            const closedInput = document.getElementById(
                `hours${day.name}Closed`
            );

            if (!openInput || !closeInput || !closedInput) {
                console.warn(`Missing opening hours fields for ${day.name}`);
                return;
            }

            const dayHours = savedHours[day.key] || {};

            openInput.value = dayHours.open || "";
            closeInput.value = dayHours.close || "";
            closedInput.checked = dayHours.closed || false;

            openInput.disabled = closedInput.checked;
            closeInput.disabled = closedInput.checked;

            closedInput.onchange = () => {
                openInput.disabled = closedInput.checked;
                closeInput.disabled = closedInput.checked;
            };

        });

    } catch (error) {

        console.error("Opening hours loading error:", error);

    }

}


// SAVE OPENING HOURS
const saveOpeningHoursBtn = document.getElementById(
    "saveOpeningHoursBtn"
);

if (saveOpeningHoursBtn) {

    saveOpeningHoursBtn.addEventListener("click", async () => {

        const user = auth.currentUser;

        const message = document.getElementById(
            "openingHoursMessage"
        );

        if (!message) {
            console.error("Opening hours message element is missing.");
            return;
        }

        if (!user || !currentBusinessId) {

            message.textContent = "Please log in to your business account.";
            message.style.color = "#ff7777";

            return;
        }

        const businessId = currentBusinessId;
        const openingHours = {};

        for (const day of openingHoursDays) {

            const openInput = document.getElementById(
                `hours${day.name}Open`
            );

            const closeInput = document.getElementById(
                `hours${day.name}Close`
            );

            const closedInput = document.getElementById(
                `hours${day.name}Closed`
            );

            if (!openInput || !closeInput || !closedInput) {

                message.textContent =
                    `Opening hours fields for ${day.name} are missing.`;

                message.style.color = "#ff7777";
                return;
            }

            const open = openInput.value;
            const close = closeInput.value;
            const closed = closedInput.checked;

            if (!closed && (!open || !close)) {

                message.textContent =
                    `Please enter opening and closing times for ${day.name}, or mark it as closed.`;

                message.style.color = "#ff7777";
                return;
            }

            openingHours[day.key] = {
                open: closed ? "" : open,
                close: closed ? "" : close,
                closed: closed
            };

        }

        saveOpeningHoursBtn.disabled = true;
        saveOpeningHoursBtn.textContent = "Saving...";

        try {

            await db.collection("businesses")
                .doc(businessId)
                .update({

                    openingHours: openingHours,

                    updatedAt: firebase.firestore.FieldValue.serverTimestamp()

                });

            message.textContent =
                "Opening hours saved successfully!";

            message.style.color = "#6ee7a8";

        } catch (error) {

            console.error("Opening hours saving error:", error);

            message.textContent =
                "Could not save opening hours. Please try again.";

            message.style.color = "#ff7777";

        } finally {

            saveOpeningHoursBtn.disabled = false;
            saveOpeningHoursBtn.textContent = "Save Opening Hours";

        }

    });

}


// =====================================
// OPENING HOURS EDITOR TOGGLE
// =====================================

const toggleOpeningHoursBtn = document.getElementById("toggleOpeningHoursBtn");
const openingHoursEditor = document.getElementById("openingHoursEditor");

if (toggleOpeningHoursBtn && openingHoursEditor) {

    toggleOpeningHoursBtn.addEventListener("click", () => {

        openingHoursEditor.hidden = !openingHoursEditor.hidden;

        toggleOpeningHoursBtn.textContent = openingHoursEditor.hidden
            ? "Manage Opening Hours +"
            : "Close Opening Hours −";

    });

}


// =====================================
// BUSINESS DASHBOARD SECTION TOGGLES
// =====================================

function setupDashboardToggle(buttonId, editorId, openText, closeText) {

    const button = document.getElementById(buttonId);
    const editor = document.getElementById(editorId);

    if (!button || !editor) return;

    button.addEventListener("click", () => {

        editor.hidden = !editor.hidden;

        button.textContent = editor.hidden
            ? openText
            : closeText;

    });

}

// BUSINESS INFORMATION
setupDashboardToggle(
    "toggleBusinessInfoBtn",
    "businessInformationEditor",
    "Edit Business Information +",
    "Close Business Information −"
);


// BUSINESS ANNOUNCEMENTS
setupDashboardToggle(
    "toggleAnnouncementsBtn",
    "businessAnnouncementEditor",
    "Manage Announcements +",
    "Close Announcements −"
);

// BUSINESS CUSTOMER REVIEWS
setupDashboardToggle(
    "toggleBusinessReviewsBtn",
    "businessReviewsSection",
    "View Customer Reviews +",
    "Close Customer Reviews −"
);

// =====================================
// LOAD BUSINESS CUSTOMER REVIEWS
// =====================================

async function loadBusinessReviews() {

    const reviewsList = document.getElementById("businessReviewsList");
    const reviewCount = document.getElementById("businessReviewCount");
    const averageRating = document.getElementById("businessAverageRating");

    if (!reviewsList || !currentBusinessId) return;

    reviewsList.textContent = "Loading customer reviews...";

    try {

        const snapshot = await db
            .collection("businesses")
            .doc(currentBusinessId)
            .collection("reviews")
            .get();

        const reviews = snapshot.docs.map(doc => doc.data());

        if (reviewCount) {
            reviewCount.textContent = reviews.length;
        }

        const average = reviews.length
            ? reviews.reduce((total, review) => total + Number(review.rating || 0), 0) / reviews.length
            : 0;

        if (averageRating) {
            averageRating.textContent = average.toFixed(1);
        }

        reviewsList.innerHTML = "";

        if (reviews.length === 0) {

            reviewsList.textContent = "No customer reviews yet.";
            return;

        }

        reviews.sort((a, b) => {
            const dateA = a.createdAt?.toDate?.() || new Date(0);
            const dateB = b.createdAt?.toDate?.() || new Date(0);

            return dateB - dateA;
        });

        reviews.forEach(review => {

            const card = document.createElement("div");
            card.className = "customer-review-card";

            const name = document.createElement("h4");
            name.textContent = review.customerName || "Customer";

            const rating = document.createElement("div");
            rating.className = "customer-review-rating";
            rating.textContent = "★".repeat(Number(review.rating || 0))
                + "☆".repeat(5 - Number(review.rating || 0));

            const comment = document.createElement("p");
            comment.textContent = review.comment || "";

            card.appendChild(name);
            card.appendChild(rating);
            card.appendChild(comment);

            reviewsList.appendChild(card);

        });

    } catch (error) {

        console.error("Error loading customer reviews:", error);

        reviewsList.textContent = "Unable to load customer reviews.";

    }

}

// =====================================
// ADMIN DASHBOARD TABS
// =====================================

const adminTabs = document.querySelectorAll(".admin-tab");

const adminTabContents = document.querySelectorAll(
    ".admin-tab-content"
);

adminTabs.forEach(tab => {

    tab.addEventListener("click", () => {

        const targetId = tab.dataset.tab;

        // Remove active state from all tabs
        adminTabs.forEach(button => {
            button.classList.remove("active");
        });

        // Hide all tab contents
        adminTabContents.forEach(content => {
            content.hidden = true;
        });

        // Activate selected tab
        tab.classList.add("active");

        const selectedContent = document.getElementById(targetId);

        if (selectedContent) {
            selectedContent.hidden = false;
        }

    });

});

console.log("Admin dashboard tabs loaded successfully.");

// =====================================
// ADMIN ACCOUNT RECOGNITION
// =====================================

const ADMIN_UID = "b3whzr0El8Ucl4uuoE6Y76idoal2";

const adminDashboardNav = document.getElementById(
    "adminDashboardNav"
);

const adminDashboardSection = document.getElementById(
    "adminDashboard"
);

auth.onAuthStateChanged(user => {

    const isAdmin = user && user.uid === ADMIN_UID;

    // Show admin navigation only to the administrator
    if (adminDashboardNav) {
        adminDashboardNav.hidden = !isAdmin;
    }

    // Restrict dashboard visibility
    if (!isAdmin && adminDashboardSection) {
        adminDashboardSection.hidden = true;
        adminDashboardSection.style.display = "none";
    }

    if (isAdmin) {
        console.log("Administrator account recognised successfully.");
    }

});

console.log("Admin account recognition loaded successfully.");

// =====================================
// ADMIN BUSINESS APPLICATIONS
// =====================================

const adminApplicationList = document.getElementById(
    "adminApplicationList"
);

// LOAD BUSINESS APPLICATIONS
function loadAdminApplications() {

    db.collection("businesses")
        .where("status", "==", "pending")
        .onSnapshot(snapshot => {

            if (!adminApplicationList) return;

            adminApplicationList.innerHTML = "";

            if (snapshot.empty) {
                adminApplicationList.textContent =
                    "There are no pending business applications.";
                return;
            }

            snapshot.forEach(doc => {

                const business = doc.data();

                const card = document.createElement("div");
                card.className = "admin-application-card";

                const name = document.createElement("h3");
                name.textContent = business.companyName || "Unnamed Business";

                const category = document.createElement("p");
                category.textContent = "Category: " + (business.category || "Not provided");

                const location = document.createElement("p");
                location.textContent = "Location: " +
                    (business.address || "Not provided");

                const email = document.createElement("p");
                email.textContent = "Email: " +
                    (business.email || "Not provided");

                const phone = document.createElement("p");
                phone.textContent = "Phone: " +
                    (business.phone || "Not provided");

                const description = document.createElement("p");
                description.textContent = business.description || "No description provided.";

                const approveButton = document.createElement("button");
                approveButton.textContent = "Approve";
                approveButton.className = "admin-approve-btn";

                approveButton.addEventListener("click", () => {
                    updateBusinessStatus(doc.id, "verified");
                });

                const rejectButton = document.createElement("button");
                rejectButton.textContent = "Reject";
                rejectButton.className = "admin-reject-btn";

                rejectButton.addEventListener("click", () => {
                    updateBusinessStatus(doc.id, "rejected");
                });

                card.append(
                    name,
                    category,
                    location,
                    email,
                    phone,
                    description,
                    approveButton,
                    rejectButton
                );

                adminApplicationList.appendChild(card);

            });

        }, error => {

            console.error("Application loading error:", error);

            adminApplicationList.textContent =
                "Unable to load applications. Check your permissions.";

        });

}


// APPROVE OR REJECT APPLICATIONS
function updateBusinessStatus(businessId, newStatus) {

    db.collection("businesses")
        .doc(businessId)
        .update({
            status: newStatus,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        })
        .then(() => {

            console.log("Business status updated:", newStatus);

        })
        .catch(error => {

            console.error("Business update error:", error);
            alert("Unable to update business status.");

        });

}


// START APPLICATION LISTENER FOR ADMIN
auth.onAuthStateChanged(user => {

    if (user && user.uid === ADMIN_UID) {
        loadAdminApplications();
    }

});

console.log("Admin business applications system loaded.");

// =====================================
// ADMIN MANAGE BUSINESSES
// =====================================

const adminBusinessList = document.getElementById("adminBusinessList");

function loadAdminBusinesses() {

    db.collection("businesses")
        .where("status", "in", ["verified", "suspended"])
        .onSnapshot(snapshot => {

            if (!adminBusinessList) return;

            adminBusinessList.innerHTML = "";

            if (snapshot.empty) {
                adminBusinessList.textContent =
                    "No businesses found.";
                return;
            }

            snapshot.forEach(doc => {

                const business = doc.data();

                const card = document.createElement("div");
                card.className = "admin-application-card";

                const name = document.createElement("h3");
                name.textContent = business.companyName || "Unnamed Business";

                const category = document.createElement("p");
                category.textContent = "Category: " + (business.category || "Not provided");

                const location = document.createElement("p");
                location.textContent = "Location: " + (business.address || "Not provided");

                const email = document.createElement("p");
                email.textContent = "Email: " + (business.email || "Not provided");

                const status = document.createElement("p");
                status.textContent = "Status: " + business.status.toUpperCase();

                const actionButton = document.createElement("button");

                if (business.status === "verified") {

                    actionButton.textContent = "Suspend Business";
                    actionButton.className = "admin-reject-btn";

                    actionButton.addEventListener("click", () => {
                        updateBusinessStatus(doc.id, "suspended");
                    });

                } else {

                    actionButton.textContent = "Restore Business";
                    actionButton.className = "admin-approve-btn";

                    actionButton.addEventListener("click", () => {
                        updateBusinessStatus(doc.id, "verified");
                    });

                }

                card.append(name, category, location, email, status, actionButton);

                adminBusinessList.appendChild(card);

            });

        }, error => {

            console.error("Business loading error:", error);

            adminBusinessList.textContent =
                "Unable to load businesses. Check your permissions.";

        });
}

auth.onAuthStateChanged(user => {
    if (user && user.uid === ADMIN_UID) {
        loadAdminBusinesses();
    }
});

console.log("Admin manage businesses system loaded.");

// =====================================
// ADMIN DASHBOARD LIVE STATISTICS
// =====================================

function loadAdminStatistics() {

    db.collection("businesses").onSnapshot(snapshot => {

        let total = 0;
        let pending = 0;
        let verified = 0;
        let rejected = 0;

        snapshot.forEach(doc => {
            total++;

            const business = doc.data();

            if (business.status === "pending") {
                pending++;
            }

            if (business.status === "verified") {
                verified++;
            }

            if (business.status === "rejected") {
                rejected++;
            }
        });

        document.getElementById("totalBusinesses").textContent = total;
        document.getElementById("pendingBusinesses").textContent = pending;
        document.getElementById("verifiedBusinesses").textContent = verified;
        document.getElementById("rejectedBusinesses").textContent = rejected;

    }, error => {
        console.error("Admin statistics error:", error);
    });
}

auth.onAuthStateChanged(user => {
    if (user && user.uid === ADMIN_UID) {
        loadAdminStatistics();
    }
});

console.log("Admin dashboard live statistics loaded.");

// =====================================
// ADMIN REGISTERED USERS
// =====================================

const adminUserList = document.getElementById("adminUserList");

function loadAdminUsers() {

    db.collection("users")
        .orderBy("createdAt", "desc")
        .onSnapshot(snapshot => {

            if (!adminUserList) return;

            adminUserList.innerHTML = "";

            if (snapshot.empty) {
                adminUserList.textContent =
                    "No registered users found yet.";
                return;
            }

            snapshot.forEach(doc => {

                const user = doc.data();

                const card = document.createElement("div");
                card.className = "admin-application-card";

                const name = document.createElement("h3");
                name.textContent = user.fullName || "Unnamed User";

                const email = document.createElement("p");
                email.textContent = "Email: " + (user.email || "Not available");

                const date = document.createElement("p");

                date.textContent = user.createdAt
                    ? "Registered: " + user.createdAt.toDate().toLocaleDateString()
                    : "Registered: Date unavailable";

                card.append(name, email, date);

                adminUserList.appendChild(card);

            });

        }, error => {

            console.error("Registered users error:", error);

            adminUserList.textContent =
                "Unable to load registered users.";

        });

}

auth.onAuthStateChanged(user => {

    if (user && user.uid === ADMIN_UID) {
        loadAdminUsers();
    }

});

console.log("Admin registered users system loaded.");

/* =====================================
   REALITY CHECK AFRICA MAP
===================================== */

window.initRCAMap = function () {

    const mapElement = document.getElementById("rcaMap");

    if (!mapElement) {
        console.error("Map container not found!");
        return;
    }

    window.rcaMap = new google.maps.Map(mapElement, {

        center: {
            lat: 0,
            lng: 20
        },

        zoom: 3,

        minZoom: 2,

        mapTypeControl: true,

        streetViewControl: false,

        fullscreenControl: true,

        styles: [
            {
                elementType: "geometry",
                stylers: [{ color: "#182820" }]
            },
            {
                elementType: "labels.text.fill",
                stylers: [{ color: "#b8c9be" }]
            },
            {
                elementType: "labels.text.stroke",
                stylers: [{ color: "#182820" }]
            },
            {
                featureType: "water",
                elementType: "geometry",
                stylers: [{ color: "#071b25" }]
            }
        ]

    });

    console.log("Reality Check Africa map loaded!");
};

/* =====================================
   REALITY CHECK AFRICA NAVIGATE MAP
===================================== */

window.initializeNavigateMap = function () {

    const mapElement = document.getElementById("navigateMap");

    if (!mapElement) {
        console.error("Navigate map container not found!");
        return;
    }

    // Check Google Maps availability
    if (!window.google || !google.maps) {
        console.error("Google Maps has not loaded yet!");
        return;
    }

    // Prevent creating the map multiple times
    if (window.rcaNavigateMap) {
        google.maps.event.trigger(window.rcaNavigateMap, "resize");
        return window.rcaNavigateMap;
    }

    try {

        window.rcaNavigateMap = new google.maps.Map(mapElement, {

            center: {
                lat: 0,
                lng: 20
            },

            zoom: 3,

            minZoom: 2,

            mapTypeControl: true,

            streetViewControl: true,

            fullscreenControl: true,

            styles: [
                {
                    elementType: "geometry",
                    stylers: [{ color: "#182820" }]
                },
                {
                    elementType: "labels.text.fill",
                    stylers: [{ color: "#b8c9be" }]
                },
                {
                    elementType: "labels.text.stroke",
                    stylers: [{ color: "#182820" }]
                },
                {
                    featureType: "water",
                    elementType: "geometry",
                    stylers: [{ color: "#071b25" }]
                }
            ]

        });

        console.log("Reality Check Africa Navigate map loaded!");

        return window.rcaNavigateMap;

    } catch (error) {

        console.error("Navigate map initialization failed:", error);

        window.rcaNavigateMap = null;

        return null;

    }

};

// =====================================
// NAVIGATE PAGE BUTTONS AND ROUTING
// =====================================

let navigateCurrentLocation = null;
let navigateRouteLines = [];
let navigateDestinationMarker = null;
let navigateStartMarker = null;

// =====================================
// GET CURRENT LOCATION
// =====================================

const navigateMyLocationBtn =
    document.getElementById("navigateMyLocation");

if (navigateMyLocationBtn) {

    navigateMyLocationBtn.addEventListener("click", () => {

        const routeInfo =
            document.getElementById("navigateRouteInfo");

        const startInput =
            document.getElementById("navigateStart");

        const addressBox =
            document.getElementById("navigateDetectedAddress");

        const streetAddress =
            document.getElementById("navigateStreetAddress");

        const areaAddress =
            document.getElementById("navigateAreaAddress");

        if (!routeInfo || !startInput) {
            console.error("Navigation location elements are missing.");
            return;
        }

        if (!navigator.geolocation) {
            routeInfo.textContent =
                "Your browser does not support location services.";
            return;
        }

        navigateMyLocationBtn.disabled = true;
        navigateMyLocationBtn.textContent = "Finding location...";
        routeInfo.textContent = "Requesting your device location...";

        if (addressBox) {
            addressBox.hidden = false;
        }

        if (streetAddress) {
            streetAddress.textContent = "Finding your street...";
        }

        if (areaAddress) {
            areaAddress.textContent = "Identifying your area...";
        }

        navigator.geolocation.getCurrentPosition(

            (position) => {

                try {

                    navigateCurrentLocation = {
                        lat: position.coords.latitude,
                        lng: position.coords.longitude
                    };

                    startInput.value = "My Current Location";

                    window.initializeNavigateMap();

                    if (!window.rcaNavigateMap) {
                        throw new Error("The navigation map could not load.");
                    }

                    window.rcaNavigateMap.panTo(navigateCurrentLocation);
                    window.rcaNavigateMap.setZoom(16);

                    if (navigateStartMarker) {
                        navigateStartMarker.setMap(null);
                    }

                    navigateStartMarker = new google.maps.Marker({
                        position: navigateCurrentLocation,
                        map: window.rcaNavigateMap,
                        title: "Your Current Location"
                    });

                    routeInfo.textContent =
                        "Your current location has been found successfully.";

                    navigateMyLocationBtn.textContent =
                        "Location Found ✓";

                    // GET STREET AND AREA NAME

                    const geocoder = new google.maps.Geocoder();

                    geocoder.geocode(
                        {
                            location: navigateCurrentLocation
                        },

                        (results, status) => {

                            if (status === "OK" && results.length) {

                                const components =
                                    results[0].address_components;

                                const getAddressPart = (types) => {

                                    const component = components.find(item =>
                                        types.some(type =>
                                            item.types.includes(type)
                                        )
                                    );

                                    return component
                                        ? component.long_name
                                        : "";
                                };

                                const streetNumber =
                                    getAddressPart(["street_number"]);

                                const street =
                                    getAddressPart(["route"]);

                                const area =
                                    getAddressPart([
                                        "sublocality_level_1",
                                        "neighborhood",
                                        "sublocality"
                                    ]);

                                const city =
                                    getAddressPart(["locality"]) ||
                                    getAddressPart([
                                        "administrative_area_level_2"
                                    ]);

                                const state =
                                    getAddressPart([
                                        "administrative_area_level_1"
                                    ]);

                                const fullStreet = [
                                    streetNumber,
                                    street
                                ].filter(Boolean).join(" ");

                                if (streetAddress) {
                                    streetAddress.textContent =
                                        fullStreet || results[0].formatted_address;
                                }

                                if (areaAddress) {
                                    areaAddress.textContent =
                                        [area, city, state]
                                            .filter(Boolean)
                                            .join(", ") ||
                                        results[0].formatted_address;
                                }

                                startInput.value =
                                    results[0].formatted_address;

                            } else {

                                console.error(
                                    "Address lookup failed:",
                                    status
                                );

                                if (streetAddress) {
                                    streetAddress.textContent =
                                        "Location found, but street name is unavailable.";
                                }

                                if (areaAddress) {
                                    areaAddress.textContent =
                                        "Your position is still available on the map.";
                                }

                            }

                        }
                    );

                } catch (error) {

                    console.error("Location display error:", error);

                    routeInfo.textContent =
                        "Map error: " + error.message;

                    navigateMyLocationBtn.textContent =
                        "📍 Use My Location";

                } finally {

                    navigateMyLocationBtn.disabled = false;

                }

            },

            (error) => {

                console.error("Location error:", error);

                if (error.code === 1) {

                    routeInfo.textContent =
                        "Location permission denied. Allow location access in your browser settings.";

                } else if (error.code === 2) {

                    routeInfo.textContent =
                        "Your device could not determine your location. Check your device location settings.";

                } else if (error.code === 3) {

                    routeInfo.textContent =
                        "Location request timed out. Please try again.";

                } else {

                    routeInfo.textContent =
                        "Unable to get your location. Please try again.";

                }

                navigateMyLocationBtn.textContent =
                    "📍 Use My Location";

                navigateMyLocationBtn.disabled = false;

            },

            {
                enableHighAccuracy: true,
                timeout: 20000,
                maximumAge: 0
            }

        );

    });

}

// SECOND USE MY LOCATION BUTTON

const navigateFindLocationBtn =
    document.getElementById("navigateFindLocationBtn");

if (navigateFindLocationBtn) {

    navigateFindLocationBtn.addEventListener("click", () => {

        if (navigateMyLocationBtn) {
            navigateMyLocationBtn.click();
        }

    });

}

// FIND ROUTE
const navigateRouteBtn =
    document.getElementById("navigateRouteButton");

if (navigateRouteBtn) {

    navigateRouteBtn.addEventListener("click", async () => {

        const startInput =
            document.getElementById("navigateStart");

        const destinationInput =
            document.getElementById("navigateDestination");

        const routeInfo =
            document.getElementById("navigateRouteInfo");

        const destinationText = destinationInput.value.trim();

        if (!destinationText) {
            alert("Please enter your destination.");
            destinationInput.focus();
            return;
        }

        navigateRouteBtn.disabled = true;
        navigateRouteBtn.textContent = "Finding route...";
        routeInfo.textContent = "Calculating your journey...";

        try {

            let origin = navigateCurrentLocation;

            // USE CURRENT LOCATION IF STARTING POINT IS EMPTY
            if (!startInput.value.trim()) {

                if (!navigator.geolocation) {
                    throw new Error("Location services are not supported.");
                }

                const position = await new Promise((resolve, reject) => {

                    navigator.geolocation.getCurrentPosition(
                        resolve,
                        reject,
                        {
                            enableHighAccuracy: true,
                            timeout: 20000,
                            maximumAge: 0
                        }
                    );

                });

                origin = {
                    lat: position.coords.latitude,
                    lng: position.coords.longitude
                };

                navigateCurrentLocation = origin;

            }

            // FIND A TYPED STARTING ADDRESS
            else if (startInput.value.trim() !== "My Current Location") {

                const { Place } =
                    await google.maps.importLibrary("places");

                const startResult = await Place.searchByText({

                    textQuery: startInput.value.trim(),

                    fields: ["location", "formattedAddress"],

                    maxResultCount: 1

                });

                if (!startResult.places?.length ||
                    !startResult.places[0].location) {

                    throw new Error("Starting location not found.");

                }

                origin = {
                    lat: startResult.places[0].location.lat(),
                    lng: startResult.places[0].location.lng()
                };

            }

            // FIND DESTINATION
            const { Place } =
                await google.maps.importLibrary("places");

            const destinationResult = await Place.searchByText({

                textQuery: destinationText,

                fields: ["location", "formattedAddress", "displayName"],

                maxResultCount: 1

            });

            if (!destinationResult.places?.length ||
                !destinationResult.places[0].location) {

                throw new Error("Destination not found.");

            }

            const destinationPlace = destinationResult.places[0];

            const destination = {
                lat: destinationPlace.location.lat(),
                lng: destinationPlace.location.lng()
            };

// CHECK EXPLORE MAP AVAILABILITY

if (!window.rcaMap) {
    throw new Error("The Explore map is not ready. Please try again.");
}

            // CALCULATE ROUTE
            const { Route } =
                await google.maps.importLibrary("routes");

            const result = await Route.computeRoutes({

                origin: origin,

                destination: destination,

                travelMode: "DRIVING",

                fields: [
                    "path",
                    "distanceMeters",
                    "durationMillis",
                    "viewport"
                ]

            });

            if (!result.routes?.length) {
                throw new Error("No route found.");
            }

            // INITIALIZE MAP
            window.initializeNavigateMap();

            // REMOVE OLD ROUTES
            navigateRouteLines.forEach(line => line.setMap(null));
            navigateRouteLines = [];

            if (navigateStartMarker) {
                navigateStartMarker.setMap(null);
            }

            if (navigateDestinationMarker) {
                navigateDestinationMarker.setMap(null);
            }

            // DRAW NEW ROUTE
            const bestRoute = result.routes[0];

            navigateRouteLines = bestRoute.createPolylines({

                polylineOptions: {
                    map: window.rcaNavigateMap,
                    strokeColor: "#10b981",
                    strokeWeight: 7,
                    strokeOpacity: 0.9
                }

            });

            // ADD START AND DESTINATION MARKERS
            navigateStartMarker = new google.maps.Marker({
                position: origin,
                map: window.rcaNavigateMap,
                title: "Starting Point"
            });

            navigateDestinationMarker = new google.maps.Marker({
                position: destination,
                map: window.rcaNavigateMap,
                title: "Destination"
            });

            window.rcaNavigateMap.fitBounds(bestRoute.viewport);

            // ROUTE DETAILS
            const distance =
                (bestRoute.distanceMeters / 1000).toFixed(2);

            const minutes =
                Math.ceil(bestRoute.durationMillis / 60000);

            routeInfo.innerHTML = `
                <div class="route-information">
                    <div>
                        <strong>${distance} km</strong>
                        <span>Distance</span>
                    </div>

                    <div>
                        <strong>${minutes} min</strong>
                        <span>Estimated driving time</span>
                    </div>
                </div>

                <a
                    class="start-navigation-button"
                    href="https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${destination.lat},${destination.lng}&travelmode=driving"
                    target="_blank"
                    rel="noopener noreferrer">
                    Start Navigation ↗
                </a>
            `;

            navigateRouteBtn.textContent = "Route Found ✓";

        } catch (error) {

            console.error("Navigate route error:", error);

            alert(error.message || "Unable to calculate this route.");

            routeInfo.textContent = "";

            navigateRouteBtn.textContent = "Find Route ↗";

        } finally {

            navigateRouteBtn.disabled = false;

        }

    });

}

// FORGOT PASSWORD PANEL NAVIGATION

const forgotPasswordBtn =
    document.getElementById("forgotPasswordBtn");

const forgotPasswordPanel =
    document.getElementById("forgotPasswordPanel");


const backToLoginBtn =
    document.getElementById("backToLoginBtn");


forgotPasswordBtn.addEventListener("click", () => {

    authForm.hidden = true;

    authSwitch.hidden = true;

    forgotPasswordPanel.hidden = false;

    document.getElementById("forgotEmail").value =
        document.getElementById("authEmail").value;

});


backToLoginBtn.addEventListener("click", () => {

    forgotPasswordPanel.hidden = true;

    authForm.hidden = false;

    authSwitch.hidden = false;

});

// SEND PASSWORD RESET EMAIL

const sendVerificationCodeBtn =
    document.getElementById("sendVerificationCodeBtn");

sendVerificationCodeBtn.addEventListener("click", async () => {

    const email = document.getElementById("forgotEmail").value.trim();

    const message = document.getElementById("forgotPasswordMessage");

    if (!email) {
        message.textContent = "Please enter your email address.";
        return;
    }

    sendVerificationCodeBtn.disabled = true;
    sendVerificationCodeBtn.textContent = "Sending...";

    try {

        await firebase.auth().sendPasswordResetEmail(email);

        message.textContent =
            "If an account exists for this email, a password-reset email will be sent. Please check your inbox and spam folder.";

        message.style.color = "green";

    } catch (error) {

        console.error("PASSWORD RESET ERROR:", error);

        message.textContent =
            "Could not send the email. Please check the address and try again.";

        message.style.color = "red";

    }

    sendVerificationCodeBtn.disabled = false;
    sendVerificationCodeBtn.textContent = "Send Verification Email";

});