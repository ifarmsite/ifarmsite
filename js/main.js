
// iFarm main JavaScript

document.addEventListener("DOMContentLoaded", function () {

    // Mobile navigation
    const menuToggle = document.getElementById("menuToggle");
    const mainNav = document.getElementById("mainNav");

    if (menuToggle && mainNav) {
        menuToggle.addEventListener("click", function () {
            mainNav.classList.toggle("active");
        });

        mainNav.querySelectorAll("a").forEach(function (link) {
            link.addEventListener("click", function () {
                mainNav.classList.remove("active");
            });
        });
    }

    // Demo form validation
    const forms = document.querySelectorAll("[data-demo-form]");

    forms.forEach(function (form) {
        form.addEventListener("submit", function (event) {
            event.preventDefault();

            if (!form.reportValidity()) return;

            alert(
                "The design is working! Account services are not connected yet."
            );
        });
    });

function buyProduct(name, price) {
  alert(
    "You selected " + name +
    " for GHS " + price.toLocaleString("en-GH") +
    ". Payment activation is coming soon."
  );
}

function showProduct(name, price, dailyIncome, totalIncome) {
  document.getElementById("productName").textContent = name;

  document.getElementById("productPrice").textContent =
    "GHS " + price.toLocaleString("en-GH");

  document.getElementById("dailyIncome").textContent =
    "GHS " + dailyIncome.toLocaleString("en-GH");

  document.getElementById("totalIncome").textContent =
    "GHS " + totalIncome.toLocaleString("en-GH");

  document.getElementById("modalBuyButton").onclick = function() {
    buyProduct(name, price);
  };

  document.getElementById("productModal").classList.add("active");
}

function closeProduct() {
  document.getElementById("productModal").classList.remove("active");
}

});
