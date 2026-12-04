/*
 * The simulator control page. It is a thin client: it collects what the presenter typed, posts it
 * to the control API and draws what the API answered. It holds no rule of its own, so every action
 * it offers works the same way as an API call with this page closed.
 */
(function () {
  "use strict";

  var API = "/api/simulator";
  var FAULT_TARGETS = ["scale", "orgatex", "scanner", "printer"];

  function byId(id) {
    return document.getElementById(id);
  }

  function setStatus(message, tone) {
    var status = byId("status");
    status.textContent = message;
    if (tone) {
      status.setAttribute("data-tone", tone);
    } else {
      status.removeAttribute("data-tone");
    }
  }

  /* The dummy's own error format: the code and the message, never a stack trace. */
  function describeFailure(body, response) {
    if (body && body.errorCode) {
      return body.errorCode + ": " + body.errorMessage;
    }
    return "The request failed with status " + response.status;
  }

  function request(method, path, payload) {
    var options = { method: method, headers: {} };
    if (payload !== undefined) {
      options.headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(payload);
    }

    return fetch(API + path, options).then(function (response) {
      return response
        .json()
        .catch(function () {
          return null;
        })
        .then(function (body) {
          if (!response.ok) {
            throw new Error(describeFailure(body, response));
          }
          return body;
        });
    });
  }

  function scenarioPayload(name) {
    var targetMg = Number(byId("target-mg").value);
    var toleranceMg = Number(byId("tolerance-mg").value);
    if (!Number.isSafeInteger(targetMg) || targetMg <= 0) {
      throw new Error(
        "The target must be a whole number of milligrams above zero",
      );
    }
    if (!Number.isSafeInteger(toleranceMg) || toleranceMg < 0) {
      throw new Error("The tolerance must be a whole number of milligrams");
    }
    return { scenario: name, targetMg: targetMg, toleranceMg: toleranceMg };
  }

  function renderScales(scales) {
    var readout = byId("scale-readout");
    readout.innerHTML = "";
    var selected = byId("scale-id").value;

    scales.forEach(function (scale) {
      var rows = [
        ["Weight", scale.reading.grossMg + " mg"],
        ["Tare", scale.reading.tareMg + " mg"],
        ["Stable", scale.reading.isStable ? "yes" : "no"],
        ["Connected", scale.isConnected ? "yes" : "no"],
        ["Calibration due", scale.calibrationDueDate || "not set"],
        ["Out of calibration", scale.isCalibrationDue ? "yes" : "no"],
      ];

      rows.forEach(function (row) {
        var term = document.createElement("dt");
        term.textContent = row[0] + (scale.scaleId === selected ? "" : "");
        var value = document.createElement("dd");
        value.textContent = row[1];
        readout.appendChild(term);
        readout.appendChild(value);
      });
    });
  }

  function renderFaults(faults) {
    var list = byId("fault-list");
    list.innerHTML = "";

    if (faults.length === 0) {
      var empty = document.createElement("li");
      empty.textContent = "No fault is active. Every dummy is available.";
      list.appendChild(empty);
      return;
    }

    faults.forEach(function (fault) {
      var item = document.createElement("li");

      var text = document.createElement("span");
      text.textContent =
        fault.target + " — " + fault.kind + ": " + fault.message;
      item.appendChild(text);

      var clear = document.createElement("button");
      clear.type = "button";
      clear.textContent = "Clear";
      clear.addEventListener("click", function () {
        request("DELETE", "/faults/" + fault.target)
          .then(function () {
            setStatus("The " + fault.target + " fault is cleared.", "ok");
            return refresh();
          })
          .catch(function (error) {
            setStatus(error.message, "error");
          });
      });

      item.appendChild(clear);
      list.appendChild(item);
    });
  }

  function renderLastTicket(job) {
    byId("last-ticket").textContent = job ? job.ticket : "Nothing printed yet.";
  }

  function refresh() {
    return request("GET", "/state")
      .then(function (state) {
        var select = byId("scale-id");
        var known = Array.prototype.map.call(select.options, function (option) {
          return option.value;
        });
        state.scales.forEach(function (scale) {
          if (known.indexOf(scale.scaleId) === -1) {
            var option = document.createElement("option");
            option.value = scale.scaleId;
            option.textContent = scale.name;
            select.appendChild(option);
          }
        });

        renderScales(state.scales);
        renderFaults(state.faults);
        renderLastTicket(state.lastPrintJob);
      })
      .catch(function (error) {
        setStatus(error.message, "error");
      });
  }

  function wire() {
    var targetSelect = byId("fault-target");
    FAULT_TARGETS.forEach(function (target) {
      var option = document.createElement("option");
      option.value = target;
      option.textContent = target;
      targetSelect.appendChild(option);
    });

    Array.prototype.forEach.call(
      document.querySelectorAll("[data-scenario]"),
      function (button) {
        button.addEventListener("click", function () {
          var name = button.getAttribute("data-scenario");
          var payload;
          try {
            payload = scenarioPayload(name);
          } catch (error) {
            setStatus(error.message, "error");
            return;
          }

          request(
            "POST",
            "/scale/" + byId("scale-id").value + "/scenario",
            payload,
          )
            .then(function () {
              setStatus("The " + name + " scenario is running.", "ok");
              return refresh();
            })
            .catch(function (error) {
              setStatus(error.message, "error");
            });
        });
      },
    );

    byId("apply-calibration").addEventListener("click", function () {
      var value = byId("calibration-date").value;
      if (!value) {
        setStatus("A calibration due date is needed.", "error");
        return;
      }

      request("POST", "/scale/" + byId("scale-id").value + "/calibration", {
        calibrationDueDate: value,
      })
        .then(function (status) {
          setStatus(
            status.isCalibrationDue
              ? "The scale is now out of calibration."
              : "The scale is in calibration.",
            "ok",
          );
          return refresh();
        })
        .catch(function (error) {
          setStatus(error.message, "error");
        });
    });

    byId("inject-fault").addEventListener("click", function () {
      var payload = { target: byId("fault-target").value };
      var kind = byId("fault-kind").value.trim();
      var message = byId("fault-message").value.trim();
      if (kind !== "") {
        payload.kind = kind;
      }
      if (message !== "") {
        payload.message = message;
      }

      request("POST", "/faults", payload)
        .then(function (fault) {
          setStatus("The " + fault.target + " is unavailable.", "ok");
          return refresh();
        })
        .catch(function (error) {
          setStatus(error.message, "error");
        });
    });

    byId("scale-id").addEventListener("change", refresh);

    refresh();
  }

  document.addEventListener("DOMContentLoaded", wire);
})();
