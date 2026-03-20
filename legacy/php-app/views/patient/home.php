<?php
require_once "../app/models/Appointment.php";
require_once "../app/models/Payment.php";

$uid = $_SESSION['user']['id'];

$upcoming = Appointment::countUpcoming($uid);
$completed = Appointment::countCompleted($uid);
$balance = Payment::balance($uid);
?>

<h1 class="text-2xl font-bold mb-6">Welcome, <?= $_SESSION['user']['name'] ?></h1>

<div class="grid grid-cols-3 gap-6">

<div class="bg-white p-6 rounded shadow">
<h2 class="text-gray-500">Upcoming</h2>
<p class="text-3xl font-bold"><?= $upcoming ?></p>
</div>

<div class="bg-white p-6 rounded shadow">
<h2 class="text-gray-500">Completed</h2>
<p class="text-3xl font-bold"><?= $completed ?></p>
</div>

<div class="bg-white p-6 rounded shadow">
<h2 class="text-gray-500">Balance</h2>
<p class="text-3xl font-bold">₱<?= number_format($balance,2) ?></p>
</div>

</div>
